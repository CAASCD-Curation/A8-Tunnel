// Temporary editorial index. Replace these records without changing the wall layout.
import type {Archive} from './model-tuned';

export type IndexScale = 'Mm' | 'M' | 'Km' | 'Ly';
export type IndexArchiveItem = {
  id: string; scale: IndexScale; title: string; image: string;
  description: string; archiveId: string;
};

export const INDEX_SCALES: {id:IndexScale;fullName:string;name:string;english:string;question:string;description:string}[] = [
  {id:'Mm',fullName:'Millimeter',name:'毫米尺度｜材料',english:'MATERIAL · TECHNOLOGY · INDUSTRY',question:'隧道由什么构成？',
    description:'关注隧道内部的材料、建造技术与工业系统，记录混凝土、钢材、防水层、照明和通风设施如何共同构成地下空间，以及这些技术背后的工业发展与社会历史。'},
  {id:'M',fullName:'Meter',name:'米尺度｜身体',english:'BODY · LABOR · PERCEPTION',question:'隧道如何被身体经历？',
    description:'关注身体如何进入、穿行和感知隧道，记录施工劳动、行走与通行、身体尺度、方向感，以及封闭空间对视觉、听觉和行动方式的影响。'},
  {id:'Km',fullName:'Kilometer',name:'千米尺度｜城市',english:'CITY · MOBILITY · TERRITORY',question:'隧道如何改变城市与地域？',
    description:'关注隧道如何连接原本分离的地域，改变城市交通、空间距离与人群流动，同时记录基础设施对地理环境、地方文化和城市关系的重塑。'},
  {id:'Ly',fullName:'Light-year',name:'光年尺度｜概念',english:'COSMOS · IMAGINATION · SPECULATION',question:'隧道如何成为通往未知的想象？',
    description:'关注隧道超越现实工程之后的想象与隐喻，包括通往未知的地下通道、科幻作品中的空间穿越、虫洞与时空连接，以及人类对不可抵达之处的设想。'},
];

export const INDEX_ARCHIVES: IndexArchiveItem[] = [];

export function scaleOfArchiveEntry(archiveId:string,category:string):IndexScale {
  const prefix=archiveId.split('-')[0];
  if(prefix.startsWith('MM')||category==='MM')return 'Mm';
  if(prefix.startsWith('KM')||category==='KM')return 'Km';
  if(prefix.startsWith('LY')||category==='LY')return 'Ly';
  if(prefix.startsWith('M')||category==='M')return 'M';
  // Entrance and exit records remain available in the index and search.
  return 'Ly';
}
export function indexArchivesFor(archive:Archive):IndexArchiveItem[]{
  return archive.entries.map(entry=>({id:entry.id,archiveId:entry.id,
    scale:scaleOfArchiveEntry(entry.id,entry.category),
    title:entry.title,image:entry.image,description:entry.description}));
}
