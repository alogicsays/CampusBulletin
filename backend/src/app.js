import express from 'express'; import cors from 'cors'; import { noticesRouter } from './routes/notices.js'; import { errorHandler } from './middleware/error.js';
export const app=express(); app.use(cors()); app.use(express.json()); app.use('/api',noticesRouter); app.get('/health',(req,res)=>res.json({ok:true})); app.use(errorHandler);
