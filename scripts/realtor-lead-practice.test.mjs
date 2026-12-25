import assert from "node:assert/strict";
import { emptyPractice, practiceIntake, stopPractice, practiceEligibility, realtorDraft } from "../lib/leads/realtor-draft.ts";
const workspace = {owner:"A",agent:"agent-A"};
const input = { ...workspace, authenticated:true, channel:"api", language:"en" };
let state = practiceIntake(emptyPractice(), workspace, input);
assert.equal(state.leads.length,1);
state = practiceIntake(state,workspace,{...input,channel:"email"});
assert.equal(state.leads.length,1);
assert.equal(state.duplicates,1);
assert.deepEqual(state.leads[0].channels,["api","email"]);
for (const overrides of [{authenticated:false},{owner:"B"},{agent:"agent-B"}]) state=practiceIntake(state,workspace,{...input,...overrides});
assert.equal(state.rejected,3);
assert.equal(state.leads.length,1);
assert.equal(practiceEligibility(state.leads[0]).eligible,false);
const other = practiceIntake(state,{owner:"B",agent:"agent-B"},{...input,owner:"B",agent:"agent-B"});
assert.equal(other.leads.length,2);
for (const reason of ["reply","booking","opt-out"]) {
 const stopped=stopPractice(other,workspace,reason);
 assert.equal(stopped.leads[0].stopped,reason);
 assert.equal(stopped.leads[1].stopped,null);
 assert.equal(practiceEligibility(stopped.leads[0]).eligible,false);
 assert.equal(practiceIntake(stopped,workspace,input).leads[0].stopped,reason);
}
state=stopPractice(state,workspace,"opt-out");
assert.equal(stopPractice(state,workspace,"booking").leads[0].stopped,"opt-out");
for(const lang of ["en","es"]) {
 const draft=realtorDraft(lang,3);
 assert.equal(draft.steps.length,5);
 assert(draft.steps.every(s=>s.type==="task"&&s.status==="draft"));
 assert.equal(draft.steps[4].delayMinutes,4320);
 assert(draft.steps[0].description.includes("STOP"));
 assert(draft.steps[1].description.includes("[BookingLink]"));
 assert.equal(draft.stats.reach,0);
 assert.equal(realtorDraft(lang,99).steps[4].delayMinutes,2880);
}
console.log("Realtor.com draft fixture checks PASS — no provider, persistence, or send paths");
