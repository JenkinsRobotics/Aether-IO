import {updates} from './updates';
import { ApplicationHome } from '@aether/session/home';
import type { AppHomeDefinition } from '@aether/session/home/types';
import { createDocument } from '../create-document';
import { EXAMPLES } from '../wiring/examples';

export const homeDefinition: AppHomeDefinition = {updates,brand:"Aether IO",appIcon:"io",appUrl:"./index.html",accept:".aetherio",uploadPattern:/\.aetherio$/i,uploadHint:"Import an .aetherio circuit.",heroLead:"Create circuits, connect components, and return to your hardware designs.",emptyHint:"Create a circuit to get started.",fallbackIcon:"document",types:[{id:"circuit",label:"Circuits",icon:"document",test:/\.aetherio$/i}],menu:[["circuit","Circuit","document"],["folder","Folder","file-folder"],["import","Import file…","import"]],start:[{kind:"circuit",title:"Circuit",tagline:"Connect components and hardware",icon:"document",action:"new-doc"},
  // Wiring examples: two recreate earlier printed Affinity diagrams, one is a robot rig.
  ...EXAMPLES.map(e=>({kind:e.id,title:e.name,tagline:e.tagline,tooltip:e.description,icon:"hardware" as const,action:"new-doc" as const}))],
create:async(kind,name,{storage,destination})=>storage.createFile(await createDocument(name,true,EXAMPLES.some(e=>e.id===kind)?kind:undefined),destination),
};
export function Home(){return <ApplicationHome definition={homeDefinition}/>;}
