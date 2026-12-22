import { Router } from 'express';
import { one } from '../db.js';
import { requireUser } from '../lib/auth.js';
import { httpError } from '../lib/security.js';
const router = Router();
router.use('/lifestyle', requireUser, (_req,res,next) => { res.set('Cache-Control','no-store'); next(); });
function dayOf(value) {
 if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw httpError(400,'Invalid date');
 const d = new Date(value+'T00:00:00Z');
 if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==value || value.slice(0,4)<'1900') throw httpError(400,'Invalid date');
 return value;
}
router.get('/lifestyle/daily/:day', async (req,res) => {
 const day=dayOf(req.params.day);
 const daily=await one('SELECT day,water_ml,reading_minutes FROM daynest_daily WHERE user_id=$1 AND day=$2',[req.user.id,day]);
 res.json({daily:daily || {day,water_ml:0,reading_minutes:0}});
});
router.put('/lifestyle/daily/:day', async (req,res) => {
 const day=dayOf(req.params.day);
 const {water_ml,reading_minutes}=req.body || {};
 if (!Number.isInteger(water_ml)||water_ml<0||water_ml>20000||!Number.isInteger(reading_minutes)||reading_minutes<0||reading_minutes>1440) throw httpError(400,'Invalid daily totals');
 const daily=await one('INSERT INTO daynest_daily(user_id,day,water_ml,reading_minutes) VALUES ($1,$2,$3,$4) ON CONFLICT(user_id,day) DO UPDATE SET water_ml=EXCLUDED.water_ml,reading_minutes=EXCLUDED.reading_minutes RETURNING day,water_ml,reading_minutes',[req.user.id,day,water_ml,reading_minutes]);
 res.json({daily});
});
export default router;
