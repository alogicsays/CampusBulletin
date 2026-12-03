import { store, isLocal } from '../services/store.js';
import { makeNotice, validateNotice, iso, dueStatus } from '../utils/notices.js';

async function enrich(notice) {
  if (!notice?.attachment) return notice;
  if (isLocal) return { ...notice, attachment: { ...notice.attachment, url: `/api/attachments/${encodeURIComponent(notice.attachment.fileKey)}` } };
  return { ...notice, attachment: { ...notice.attachment, url: await store.downloadUrl(notice.attachment.fileKey) } };
}
const active = (n) => n.status === 'PUBLISHED' && (!n.expiresAt || new Date(n.expiresAt) > new Date());
export async function publicList(req,res) { const all = await store.list(); const q = (req.query.search || '').toLowerCase(); const filtered = all.filter(n => active(n) && (!q || n.title.toLowerCase().includes(q)) && (!req.query.department || n.department === req.query.department) && (!req.query.category || n.category === req.query.category)); res.json(await Promise.all(filtered.map(enrich))); }
export async function getOne(req,res) { const n = await store.get(req.params.id); if (!n || !active(n)) return res.status(404).json({error:'Notice not found.'}); res.json(await enrich(n)); }
export async function adminList(req,res) { res.json(await Promise.all((await store.list()).map(enrich))); }
export async function stats(req,res) { const all = await store.list(); res.json({ total: all.length, scheduled: all.filter(n=>n.status==='SCHEDULED').length, published: all.filter(active).length, expired: all.filter(n=>n.status==='EXPIRED' || (n.status==='PUBLISHED' && n.expiresAt && new Date(n.expiresAt)<=new Date())).length }); }
export async function create(req,res) { const errors = validateNotice(req.body); if(errors.length) return res.status(400).json({errors}); let file = req.file; if(file) file.fileKey = await store.saveFile(file); const n = await store.put(makeNotice(req.body, file)); res.status(201).json(await enrich(n)); }
export async function update(req,res) { const old = await store.get(req.params.id); if(!old) return res.status(404).json({error:'Notice not found.'}); const errors = validateNotice(req.body,{partial:true}); if(errors.length) return res.status(400).json({errors}); let changes = {...req.body}; ['publishNow'].forEach(k=>delete changes[k]); if(changes.publishAt) { changes.publishAt = iso(changes.publishAt); changes.status = dueStatus(req.body.publishNow === true || req.body.publishNow === 'true', changes.publishAt); } if(changes.expiresAt) changes.expiresAt = iso(changes.expiresAt); if(req.file){ req.file.fileKey = await store.saveFile(req.file); changes.attachment={name:req.file.originalname,type:req.file.mimetype,size:req.file.size,fileKey:req.file.fileKey}; } res.json(await enrich(await store.update(req.params.id, changes))); }
export async function remove(req,res) { if(!await store.get(req.params.id)) return res.status(404).json({error:'Notice not found.'}); await store.remove(req.params.id); res.status(204).end(); }
export async function localAttachment(req,res) { if(!isLocal) return res.status(404).end(); const f=await store.readFile(req.params[0]); if(!f) return res.status(404).end(); res.type(f.type).send(f.buffer); }
