import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFounder } from '../src/lib/policy';
test('somente o e-mail exato configurado tem autorização',()=>{
  assert.equal(isFounder('founder@teenman.com','founder@teenman.com'),true);
  for(const email of [undefined,'','other@teenman.com','Founder@teenman.com',' founder@teenman.com']) assert.equal(isFounder(email,'founder@teenman.com'),false);
  assert.equal(isFounder(undefined,undefined),false);
  assert.equal(isFounder('founder@teenman.com',undefined),false);
});
