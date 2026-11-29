// Coordinates traced from the supplied 1260 × 885 reference, in SVG units.
export const MINI_MAP = {
  width:1260,height:885,totalMeters:6320,
  startX:89,endX:1174,squareSize:38,
  gridX:54.75,gridY:63.25,
  outlines:[
    {fill:'#7c7c7c',d:'M69 314H279V279H409V504H83V443L69 429Z'},
    {fill:'#fff200',d:'M409 279H537V314H674L890 372V562L674 504H409Z'},
    {fill:'#7c7c7c',d:'M890 372H1193V578H991V562H890Z'},
  ],
} as const;

export type NavigationRange={start:number;cameraEnd:number};
export const clampProgress=(value:number)=>Math.max(0,Math.min(1,value));
export function mapProgress(position:number,range:NavigationRange){
  return range.cameraEnd>range.start?clampProgress((position-range.start)/(range.cameraEnd-range.start)):0;
}
export function tunnelPosition(progress:number,range:NavigationRange){
  return range.start+clampProgress(progress)*(range.cameraEnd-range.start);
}
export function locatorX(progress:number){return MINI_MAP.startX+clampProgress(progress)*(MINI_MAP.endX-MINI_MAP.startX);}
export function locatorY(x:number){
  // Follow the passage through the sloping section; keep the square inside it.
  return x<=674?407:x<890?407+(x-674)/216*60:467;
}
