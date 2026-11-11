import {updates} from './updates';
import { ApplicationHome } from '@aether/session/home';
import type { AppHomeDefinition } from '@aether/session/home/types';
import { createDocument } from '../create-document';

export const homeDefinition: AppHomeDefinition = {updates,brand:"Aether IO",appIcon:"io",appUrl:"./index.html",accept:".aetherio",uploadPattern:/\.aetherio$/i,uploadHint:"Import an .aetherio circuit.",heroLead:"Create circuits, connect components, and return to your hardware designs.",emptyHint:"Create a circuit to get started.",fallbackIcon:"document",types:[{id:"circuit",label:"Circuits",icon:"document",test:/\.aetherio$/i}],menu:[["circuit","Circuit","document"],["folder","Folder","file-folder"],["import","Import file…","import"]],start:[{kind:"circuit",title:"Circuit",tagline:"Connect components and hardware",icon:"document",action:"new-doc"}],create:async(_kind,name,{storage,destination})=>storage.createFile(await createDocument(name),destination),
};
export function Home(){return <ApplicationHome definition={homeDefinition}/>;}
