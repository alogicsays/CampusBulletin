import test from 'node:test'; import assert from 'node:assert/strict'; import { validateNotice, makeNotice, dueStatus } from '../src/utils/notices.js';
const valid={title:'Library hours',description:'Library opens until 8 PM.',department:'Library',category:'Announcement',publishNow:true};
test('valid notice has published status when immediate',()=>{const n=makeNotice(valid);assert.equal(n.status,'PUBLISHED');assert.ok(n.noticeId);});
test('future publication is scheduled',()=>assert.equal(dueStatus(false,'2099-01-01T10:00:00Z'),'SCHEDULED'));
test('invalid dates and missing fields are rejected',()=>{assert.ok(validateNotice({title:'',description:'',department:'',category:'',publishAt:'bad'}).length>=4);assert.ok(validateNotice({...valid,publishAt:'2030-01-02T00:00:00Z',expiresAt:'2030-01-01T00:00:00Z'}).includes('Expiry must be after publication time.'));});
