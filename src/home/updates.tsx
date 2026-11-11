import type {ApplicationUpdate} from '@aether/ui';
import {AppUpdateArtwork} from '@aether/session/home/artwork';
const features = [
  {id:'circuits',title:'Connect your ideas',description:'Place components and draw wires in the early circuit editor. Save your design as an Aether IO document.',status:'Preview',scene:'circuit',color:'#a6cbbb'},
  {id:'simulation',title:'Test before you build',description:'Circuit simulation is planned. The current interface is not connected to a circuit solver.',status:'Planned',scene:'circuit',color:'#b9c9e6'},
  {id:'fabrication',title:'From board to build',description:'Fabrication and assembly exports are planned as board and footprint support develops.',status:'Planned',scene:'board',color:'#e6c28e'},
 ];
export const updates:ApplicationUpdate[] = features.map(({scene,...item})=>({...item,status:item.status as ApplicationUpdate['status'],artwork:<AppUpdateArtwork scene={scene as Parameters<typeof AppUpdateArtwork>[0]['scene']}/>}));
