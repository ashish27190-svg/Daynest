import { Router } from 'express';
import { one, many, query } from '../db.js';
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
 const daily=await one('SELECT day::text AS day,water_ml,reading_minutes,sleep_minutes,mood FROM daynest_daily WHERE user_id=$1 AND day=$2',[req.user.id,day]);
 res.json({daily:daily || {day,water_ml:null,reading_minutes:null,sleep_minutes:null,mood:null}});
});
router.put('/lifestyle/daily/:day', async (req,res) => {
 const day=dayOf(req.params.day);
 const {water_ml,reading_minutes}=req.body || {};
 if (!(water_ml===null||(Number.isInteger(water_ml)&&water_ml>=0&&water_ml<=20000))||!(reading_minutes===null||(Number.isInteger(reading_minutes)&&reading_minutes>=0&&reading_minutes<=1440))) throw httpError(400,'Invalid daily totals');
 const daily=await one('INSERT INTO daynest_daily(user_id,day,water_ml,reading_minutes) VALUES ($1,$2,$3,$4) ON CONFLICT(user_id,day) DO UPDATE SET water_ml=EXCLUDED.water_ml,reading_minutes=EXCLUDED.reading_minutes RETURNING day,water_ml,reading_minutes',[req.user.id,day,water_ml,reading_minutes]);
 res.json({daily});
});
router.get('/lifestyle/habits/:day', async(req,res)=>{
 const day=dayOf(req.params.day);
 const habits=await many(`SELECT h.id,h.name,h.archived_at,h.weekdays, ARRAY(SELECT d.day::text FROM daynest_habit_days d WHERE d.user_id=h.user_id AND d.habit_id=h.id AND d.day BETWEEN $2::date-83 AND $2::date ORDER BY d.day) AS completed FROM daynest_habits h WHERE h.user_id=$1 ORDER BY h.archived_at NULLS FIRST,h.created_at`,[req.user.id,day]);
 res.json({habits});
});
router.post('/lifestyle/habits',async(req,res)=>{
 const name=typeof req.body?.name==='string'?req.body.name.trim():'';
 if(!name||name.length>100)throw httpError(400,'Enter a habit name of 1–100 characters.');
 const habit=await one('INSERT INTO daynest_habits(user_id,name) VALUES($1,$2) RETURNING id,name',[req.user.id,name]);
 res.status(201).json({habit});
});
router.put('/lifestyle/habits/:id/schedule',async(req,res)=>{const id=req.params.id,days=req.body?.weekdays;if(!/^[0-9a-f-]{36}$/i.test(id)||!Array.isArray(days)||!days.length||days.length>7||new Set(days).size!==days.length||!days.every(d=>Number.isInteger(d)&&d>=0&&d<=6))throw httpError(400,'Invalid schedule');const habit=await one('UPDATE daynest_habits SET weekdays=$3 WHERE user_id=$1 AND id=$2 RETURNING id,weekdays',[req.user.id,id,days]);if(!habit)throw httpError(404,'Habit not found');res.json({habit});});
router.put('/lifestyle/habits/:id/:day',async(req,res)=>{
 const day=dayOf(req.params.day),id=req.params.id;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||typeof req.body?.done!=='boolean')throw httpError(400,'Invalid completion');
 const habit=await one('SELECT id FROM daynest_habits WHERE user_id=$1 AND id=$2 AND archived_at IS NULL',[req.user.id,id]);
 if(!habit)throw httpError(404,'Habit not found');
 if(req.body.done)await query('INSERT INTO daynest_habit_days(user_id,habit_id,day) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[req.user.id,id,day]);
 else await query('DELETE FROM daynest_habit_days WHERE user_id=$1 AND habit_id=$2 AND day=$3',[req.user.id,id,day]);
 res.json({ok:true});
});
router.put('/lifestyle/wellbeing/:day',async(req,res)=>{
 const day=dayOf(req.params.day);
 const {sleep_minutes,mood}=req.body||{};
 if(!(sleep_minutes===null||(Number.isInteger(sleep_minutes)&&sleep_minutes>=0&&sleep_minutes<=1440))||!(mood===null||(Number.isInteger(mood)&&mood>=1&&mood<=5)))throw httpError(400,'Invalid sleep or mood value');
 const daily=await one('INSERT INTO daynest_daily(user_id,day,sleep_minutes,mood) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,day) DO UPDATE SET sleep_minutes=EXCLUDED.sleep_minutes,mood=EXCLUDED.mood RETURNING day,sleep_minutes,mood',[req.user.id,day,sleep_minutes,mood]);
 res.json({daily});
});
router.get('/lifestyle/goals',async(req,res)=>{
 const goals=await one('SELECT water_ml,reading_minutes FROM daynest_goals WHERE user_id=$1',[req.user.id]);
 res.json({goals:goals||{water_ml:null,reading_minutes:null}});
});
router.put('/lifestyle/goals',async(req,res)=>{
 const {water_ml,reading_minutes}=req.body||{};
 const valid=(v,max)=>v===null||(Number.isInteger(v)&&v>=1&&v<=max);
 if(!valid(water_ml,20000)||!valid(reading_minutes,1440))throw httpError(400,'Invalid goal');
 const goals=await one('INSERT INTO daynest_goals(user_id,water_ml,reading_minutes) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET water_ml=EXCLUDED.water_ml,reading_minutes=EXCLUDED.reading_minutes RETURNING water_ml,reading_minutes',[req.user.id,water_ml,reading_minutes]);
 res.json({goals});
});
router.get('/lifestyle/week/:day',async(req,res)=>{
 const day=dayOf(req.params.day);
 const days=await many('SELECT day::text AS day,water_ml,reading_minutes,sleep_minutes,mood FROM daynest_daily WHERE user_id=$1 AND day BETWEEN $2::date-6 AND $2::date ORDER BY day',[req.user.id,day]);
 res.json({days});
});
router.patch('/lifestyle/habits/:id',async(req,res)=>{
 const id=req.params.id;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw httpError(400,'Invalid habit');
 const {name,archived}=req.body||{};
 if(typeof name!=='string'||!name.trim()||name.trim().length>100||typeof archived!=='boolean')throw httpError(400,'Invalid habit settings');
 const habit=await one('UPDATE daynest_habits SET name=$3,archived_at=CASE WHEN $4 THEN COALESCE(archived_at,now()) ELSE NULL END WHERE user_id=$1 AND id=$2 RETURNING id,name,archived_at',[req.user.id,id,name.trim(),archived]);
 if(!habit)throw httpError(404,'Habit not found');
 res.json({habit});
});
function weekStart(value){const day=dayOf(value);if(new Date(day+'T00:00:00Z').getUTCDay()!==1)throw httpError(400,'Choose a Monday');return day;}
router.get('/lifestyle/reset/:day',async(req,res)=>{
 const day=weekStart(req.params.day);
 const reset=await one('SELECT wins,adjustment,priority FROM daynest_weekly_reset WHERE user_id=$1 AND week_start=$2',[req.user.id,day]);
 res.json({reset:reset||{wins:'',adjustment:'',priority:''}});
});
router.put('/lifestyle/reset/:day',async(req,res)=>{
 const day=weekStart(req.params.day),{wins,adjustment,priority}=req.body||{};
 if(![wins,adjustment,priority].every(v=>typeof v==='string'&&v.length<=2000))throw httpError(400,'Each reflection must be at most 2000 characters');
 const reset=await one('INSERT INTO daynest_weekly_reset(user_id,week_start,wins,adjustment,priority) VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id,week_start) DO UPDATE SET wins=EXCLUDED.wins,adjustment=EXCLUDED.adjustment,priority=EXCLUDED.priority RETURNING wins,adjustment,priority',[req.user.id,day,wins,adjustment,priority]);
 res.json({reset});
});
router.get('/lifestyle/journal/:day',async(req,res)=>{const day=dayOf(req.params.day);res.json({body:(await one('SELECT body FROM daynest_journal WHERE user_id=$1 AND day=$2',[req.user.id,day]))?.body||''});});
router.put('/lifestyle/journal/:day',async(req,res)=>{const day=dayOf(req.params.day),body=req.body?.body;if(typeof body!=='string'||body.length>20000)throw httpError(400,'Invalid journal');await query('INSERT INTO daynest_journal(user_id,day,body) VALUES($1,$2,$3) ON CONFLICT(user_id,day) DO UPDATE SET body=EXCLUDED.body',[req.user.id,day,body]);res.json({ok:true});});
router.get('/lifestyle/vision',async(req,res)=>res.json({items:await many('SELECT id,title,detail,done FROM daynest_vision WHERE user_id=$1 ORDER BY done,title',[req.user.id])}));
router.post('/lifestyle/vision',async(req,res)=>{const {title,detail}=req.body||{};if(typeof title!=='string'||!title.trim()||title.length>150||typeof detail!=='string'||detail.length>2000)throw httpError(400,'Invalid vision goal');res.status(201).json({item:await one('INSERT INTO daynest_vision(user_id,title,detail) VALUES($1,$2,$3) RETURNING id,title,detail,done',[req.user.id,title.trim(),detail])});});
router.patch('/lifestyle/vision/:id',async(req,res)=>{if(!/^[0-9a-f-]{36}$/i.test(req.params.id)||typeof req.body?.done!=='boolean')throw httpError(400,'Invalid goal');const item=await one('UPDATE daynest_vision SET done=$3 WHERE user_id=$1 AND id=$2 RETURNING id,title,detail,done',[req.user.id,req.params.id,req.body.done]);if(!item)throw httpError(404,'Goal not found');res.json({item});});
router.get('/lifestyle/year/:day',async(req,res)=>{const day=dayOf(req.params.day);res.json({months:await many("SELECT extract(month from day)::int AS month,count(water_ml)::int AS water_days,count(reading_minutes)::int AS reading_days,coalesce(sum(reading_minutes),0)::int AS reading_minutes,count(sleep_minutes)::int AS sleep_days FROM daynest_daily WHERE user_id=$1 AND day>=date_trunc('year',$2::date) AND day<date_trunc('year',$2::date)+interval '1 year' GROUP BY 1 ORDER BY 1",[req.user.id,day])});});
export default router;
