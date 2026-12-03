import { Router } from 'express'; import multer from 'multer'; import { env } from '../config/env.js'; import { adminAuth } from '../middleware/adminAuth.js'; import * as c from '../controllers/notices.js';
const upload=multer({ storage: multer.memoryStorage(), limits:{fileSize:env.maxFileSize}, fileFilter:(req,file,cb)=>cb(null,['application/pdf','image/jpeg','image/png'].includes(file.mimetype)) });
export const noticesRouter=Router();
noticesRouter.get('/notices',c.publicList); noticesRouter.get('/notices/:id',c.getOne); noticesRouter.get('/attachments/*',c.localAttachment);
noticesRouter.post('/notices',adminAuth,upload.single('attachment'),c.create); noticesRouter.put('/notices/:id',adminAuth,upload.single('attachment'),c.update); noticesRouter.delete('/notices/:id',adminAuth,c.remove);
noticesRouter.get('/admin/notices',adminAuth,c.adminList); noticesRouter.get('/admin/stats',adminAuth,c.stats);
