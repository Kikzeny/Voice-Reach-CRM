import { internalProviderFetch } from "@/lib/billing/internal/execution";
import { hasInternalAccess } from "@/lib/billing/internal/service";
const ELEVENLABS_BASE = "https://api.elevenlabs.io/v1";

function elevenLabsApiKey(): string | null {
  const raw = process.env.ELEVENLABS_API_KEY?.trim();
  if (!raw) return null;
  // Common mistake: people paste the key *name/id* instead of the secret.
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(raw) || (!raw.startsWith("sk_") && raw.length < 20)) {
    return raw; // still try; clearer error below if 401
  }
  return raw;
}

export function isElevenLabsConfigured(): boolean {
  return Boolean(elevenLabsApiKey());
}

export function defaultElevenLabsVoiceId(): string {
  return process.env.ELEVENLABS_VOICE_ID ?? "21m00Tcm4TlvDq8ikWAM";
}

export function configuredEnvVoice(): { voiceId: string; label: string } | null {
  const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim();
  if (!voiceId) return null;
  return { voiceId, label: process.env.ELEVENLABS_VOICE_LABEL?.trim() || "My voice" };
}

export async function resolveOwnerVoiceId(
  ownerId: string,
  options?: { voiceProfileId?: string; voiceId?: string },
): Promise<string> {
  if (options?.voiceId?.trim()) {
    const requested=options.voiceId.trim();
    if(requested===defaultElevenLabsVoiceId())return requested;
    const {supabaseAdmin}=await import("@/lib/supabaseAdmin");
    const own=await supabaseAdmin.from("voice_profiles").select("provider_voice_id").eq("owner_id",ownerId).eq("provider_voice_id",requested).maybeSingle();
    if(own.error||!own.data)throw new Error("Voice is not authorized for this account.");
    return own.data.provider_voice_id;
  }

  if (options?.voiceProfileId) {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const { data: profile } = await supabaseAdmin
      .from("voice_profiles")
      .select("provider_voice_id")
      .eq("id", options.voiceProfileId)
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (profile?.provider_voice_id) return profile.provider_voice_id;
    throw new Error("Voice profile is not available to this account.");
  }

  const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
  const saved=await supabaseAdmin.from("audit_logs").select("metadata").eq("owner_id",ownerId).eq("entity_type","user_settings").eq("action","SETTINGS_SAVED").order("created_at",{ascending:false}).limit(1).maybeSingle();
  if(saved.error)throw new Error("Your voice preference could not be verified. Retry before generating audio.");
  const preferred=saved.data?.metadata?.settings?.brandKit?.preferredAiVoiceProfileId;
  if(preferred){const {data,error}=await supabaseAdmin.from("voice_profiles").select("provider_voice_id").eq("owner_id",ownerId).eq("id",preferred).maybeSingle();if(error||!data?.provider_voice_id)throw new Error("Your preferred voice is unavailable. Choose another authorized voice explicitly.");return data.provider_voice_id;}
  const { data: latestProfile } = await supabaseAdmin
    .from("voice_profiles")
    .select("provider_voice_id")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (latestProfile?.provider_voice_id) return latestProfile.provider_voice_id;

  return defaultElevenLabsVoiceId();
}

export async function synthesizeSpeech(options: {
  ownerId?: string;
  operationKey?: string;
  text: string;
  voiceId?: string;
  modelId?: string;
}): Promise<ArrayBuffer> {
  const apiKey = elevenLabsApiKey();
  if (!apiKey) throw new Error("ELEVENLABS_API_KEY is not configured");

  const voiceId = options.voiceId ?? defaultElevenLabsVoiceId();
  const modelId = options.modelId ?? process.env.ELEVENLABS_MODEL_ID ?? "eleven_turbo_v2_5";

  if(options.ownerId&&await hasInternalAccess(options.ownerId)&&options.text.length>5000)throw Error("Audio input exceeds the verified cost envelope.");
  const response = await internalProviderFetch(`${ELEVENLABS_BASE}/text-to-speech/${voiceId}`, {
    method: "POST",
    signal:AbortSignal.timeout(45000),
    headers: {
      "xi-api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "audio/mpeg",
    },
    body: JSON.stringify({
      text: options.text,
      model_id: modelId,
      voice_settings: { stability: 0.45, similarity_boost: 0.75 },
    }),
  }, {ownerId:options.ownerId,operationKey:options.operationKey,kind:"ai",units:1,contract:`elevenlabs:${modelId}:text5000-v1`});

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    if (response.status === 401) {
      const looksLikeId = !apiKey.startsWith("sk_");
      throw new Error(
        looksLikeId
          ? "ElevenLabs 401 - that value is not a valid API secret. In ElevenLabs → Developers → API Keys, create a key and copy the full secret (usually starts with sk_). Paste that into Vercel as ELEVENLABS_API_KEY (Production), then Redeploy. Do not paste the Key ID / name."
          : "ElevenLabs rejected the API key (401). Create a new key in ElevenLabs → Developers → API Keys (enable Text to Speech), paste the full secret into Vercel ELEVENLABS_API_KEY, then Redeploy.",
      );
    }
    if (response.status === 404) {
      throw new Error(
        "ElevenLabs voice ID not found. Link your voice in Voice Scripts (paste Voice ID from ElevenLabs → Voices), or set ELEVENLABS_VOICE_ID in Vercel.",
      );
    }
    throw new Error(`ElevenLabs TTS failed (${response.status}): ${detail.slice(0, 200)}`);
  }

  return response.arrayBuffer();
}

export async function cloneVoiceFromSample(options: {
  ownerId?: string;
  name: string;
  sampleBuffer: ArrayBuffer;
  sampleFileName?: string;
}): Promise<{ voiceId: string }> {
  const apiKey = elevenLabsApiKey();
  if (!apiKey) throw new Error("ELEVENLABS_API_KEY is not configured");

  if(options.ownerId&&await hasInternalAccess(options.ownerId))throw Error("Voice cloning requires separate verified setup/recurring fee approval; no provider request made.");
  const form = new FormData();
  form.append("name", options.name);
  form.append(
    "files",
    new Blob([options.sampleBuffer], { type: "audio/mpeg" }),
    options.sampleFileName ?? "sample.mp3",
  );
  form.append("description", "ARI cloned voice");

  const response = await fetch(`${ELEVENLABS_BASE}/voices/add`, {
    method: "POST",
    headers: { "xi-api-key": apiKey },
    body: form,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    if (response.status === 401 && detail.includes("create_instant_voice_clone")) {
      throw new ElevenLabsCloneNotAllowedError();
    }
    throw new Error(`ElevenLabs clone failed (${response.status}): ${detail.slice(0, 200)}`);
  }

  const json = (await response.json()) as { voice_id?: string };
  if (!json.voice_id) throw new Error("ElevenLabs clone returned no voice_id");
  return { voiceId: json.voice_id };
}

export class ElevenLabsCloneNotAllowedError extends Error {
  constructor() {
    super("ELEVENLABS_CLONE_NOT_ALLOWED");
    this.name = "ElevenLabsCloneNotAllowedError";
  }
}

export async function verifyElevenLabsVoice(voiceId: string): Promise<boolean> {
  const apiKey = elevenLabsApiKey();
  if (!apiKey) return false;

  const response = await fetch(`${ELEVENLABS_BASE}/voices/${encodeURIComponent(voiceId)}`, {
    headers: { "xi-api-key": apiKey },
  });
  return response.ok;
}

/** Verify the selected authorized voice's provider name; never select or substitute another voice. */
export async function verifyProviderVoiceName(voiceId:string,expected:"Sapphire"):Promise<boolean> {
 const key=elevenLabsApiKey();if(!key)return false;
 try {const response=await fetch(`${ELEVENLABS_BASE}/voices/${encodeURIComponent(voiceId)}`,{headers:{"xi-api-key":key},signal:AbortSignal.timeout(15000)});if(!response.ok)return false;const data=await response.json() as {name?:string};return data.name?.trim().toLowerCase()===expected.toLowerCase();}catch{return false;}
}
