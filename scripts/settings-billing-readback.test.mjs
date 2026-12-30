import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billingForSettingsRead, billingForSettingsWrite } from '../lib/billing/verification.ts';
const saved = {planId:'growth',planName:'Growth',monthlyPrice:99,voiceMinutesUsed:5,voiceMinutesLimit:50,subscriptionStatus:'trialing',billingPeriod:'monthly',billedAmount:99};
test('failed verification cannot restore cached trial or billed amount after a settings save',()=>{const out=billingForSettingsRead(saved,{verified:false,status:'none'});assert.equal(out.subscriptionStatus,'none');assert.equal(out.billedAmount,undefined);assert.equal(out.billingPeriod,undefined);assert.equal(out.planId,'growth');assert.equal(saved.subscriptionStatus,'trialing');assert.equal(billingForSettingsWrite(saved,5).subscriptionStatus,'trialing');});
test('verified provider result is reflected without altering saved entitlement',()=>{const out=billingForSettingsRead(saved,{verified:true,status:'active',billingPeriod:'yearly',billedAmount:990});assert.equal(out.subscriptionStatus,'active');assert.equal(out.billingPeriod,'yearly');assert.equal(out.billedAmount,990);assert.equal(saved.subscriptionStatus,'trialing');});
