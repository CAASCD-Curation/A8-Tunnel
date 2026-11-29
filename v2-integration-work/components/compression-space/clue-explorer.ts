import type {ArchiveDestination} from './archive-destinations';
import {CLUE_WORDS,type ClueScale} from './fifth-clue';
import {scaleOfArchiveEntry} from './index-data';

export const CLUE_RULER_STEP=160;
export function centeredClueIndex(scrollLeft:number,viewportWidth:number){
 const gutter=Math.max(24,(viewportWidth-CLUE_RULER_STEP)/2);
 const center=scrollLeft+viewportWidth/2;
 return Math.max(0,Math.min(CLUE_WORDS.length-1,Math.round((center-gutter-CLUE_RULER_STEP/2)/CLUE_RULER_STEP)));
}

export const CLUE_BRANCHES=[
 {id:'E1',label:'入口'}, {id:'MM',label:'毫米 · 材料'}, {id:'M',label:'米 · 身体'},
 {id:'KM',label:'千米 · 城市'}, {id:'LY',label:'光年 · 概念'}, {id:'E2',label:'出口'},
] as const;

// Membership comes only from the archive's original tags. Repeated spatial
// instances collapse to a single case, retaining its original detail record.
export function clueExplorerCases(items:ArchiveDestination[],keyword:string,scale:ClueScale='all'){
 if(!(CLUE_WORDS as readonly string[]).includes(keyword))return [];
 return [...new Map(items.map(item=>[item.entry.id,item])).values()]
  .filter(({entry})=>entry.tags.includes(keyword)&&(scale==='all'||
   !['E1','E2'].includes(entry.category)&&scaleOfArchiveEntry(entry.id,entry.category)===scale))
  .sort((a,b)=>a.entry.id.localeCompare(b.entry.id,undefined,{numeric:true}));
}

export function clueExplorerBranches(cases:ArchiveDestination[]){
 return CLUE_BRANCHES.map(branch=>({...branch,cases:cases.filter(item=>item.entry.category===branch.id)}))
  .filter(branch=>branch.cases.length>0);
}
