import {LESSONS} from '../viewer/lesson_content.js';

const LESSON_KEYS=new Set(['id','title','minutes','summary','goals','steps','audience','reviewStatus','reviewedAt','reviewedBy','category','referenceOnly','version']);
const STEP_KEYS=new Set(['title','text','observe','anatomy','surgical','question','answer','sources','scene','regions','evidenceClass','notes','targets','referencePlate']);
const TARGET_KEYS=new Set(['kind','id','label']);
export const LESSON_NON_CONTENT_KEYS=Object.freeze({reviewStatus:'publication state',reviewedAt:'review date metadata',reviewedBy:'reviewer attribution metadata',referenceOnly:'reference-mode flag',version:'content version metadata'});
export const STEP_NON_CONTENT_KEYS=Object.freeze({scene:'interactive scene and camera state',referencePlate:'interactive reference-media handle'});
const TARGET_NON_CONTENT_KEYS=Object.freeze({kind:'interactive target type',id:'interactive target identifier'});

function assertKeys(value,allowed,excluded,label){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error(`Expected ${label} object`);
  for(const key of Object.keys(value))if(!allowed.has(key)&&!Object.hasOwn(excluded,key))throw Error(`Unknown ${label} key: ${key}`);
}

export function validateLessonKeys(lessons=LESSONS){
  if(!Array.isArray(lessons)||lessons.length!==20)throw Error(`Expected exactly 20 lessons, found ${lessons?.length??'invalid'}`);
  const ids=new Set();
  for(const lesson of lessons){
    assertKeys(lesson,LESSON_KEYS,LESSON_NON_CONTENT_KEYS,'lesson');
    if(typeof lesson.id!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(lesson.id)||ids.has(lesson.id))throw Error(`Invalid or duplicate lesson id: ${lesson.id}`);
    if(typeof lesson.title!=='string'||!lesson.title.trim()||typeof lesson.summary!=='string'||!lesson.summary.trim()||typeof lesson.category!=='string'||!lesson.category.trim()||typeof lesson.audience!=='string'||!lesson.audience.trim())throw Error(`Invalid lesson text: ${lesson.id}`);
    if(!Number.isInteger(lesson.minutes)||lesson.minutes<=0||!Array.isArray(lesson.goals)||lesson.goals.some(goal=>typeof goal!=='string'||!goal.trim())||!Array.isArray(lesson.steps)||!lesson.steps.length)throw Error(`Invalid lesson metadata: ${lesson.id}`);
    ids.add(lesson.id);
    lesson.steps.forEach((step,index)=>{
      assertKeys(step,STEP_KEYS,STEP_NON_CONTENT_KEYS,`step ${lesson.id}/${index+1}`);
      for(const field of ['title','text','observe','surgical','question','answer','notes','evidenceClass'])if(typeof step[field]!=='string'||!step[field].trim())throw Error(`Invalid step ${lesson.id}/${index+1} field ${field}`);
      if(!Array.isArray(step.anatomy)||step.anatomy.some(item=>typeof item!=='string'||!item.trim())||!Array.isArray(step.sources)||!Array.isArray(step.regions)||(step.targets!=null&&!Array.isArray(step.targets)))throw Error(`Invalid step ${lesson.id}/${index+1} arrays`);
      for(const target of step.targets||[]){
        assertKeys(target,TARGET_KEYS,TARGET_NON_CONTENT_KEYS,`target ${lesson.id}/${index+1}`);
        if(typeof target.label!=='string'||!target.label.trim())throw Error(`Invalid target label ${lesson.id}/${index+1}`);
      }
    });
  }
  return true;
}
