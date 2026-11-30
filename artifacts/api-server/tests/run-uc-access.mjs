import {build} from 'esbuild';
import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const root=path.resolve(import.meta.dirname,'../../..');
const output=path.join(import.meta.dirname,'.uc-access.integration.mjs');
try{
 await build({absWorkingDir:root,entryPoints:['artifacts/api-server/tests/uc-access.integration.ts'],bundle:true,platform:'node',format:'esm',external:['pg-native','express','cookie-parser'],banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"},outfile:output,plugins:[{name:'fixture-sheets',setup(build){build.onResolve({filter:/^googleapis$/},()=>({path:'googleapis',namespace:'fixture'}));build.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`export const google={auth:{GoogleAuth:class{}},sheets:()=>({spreadsheets:{values:{get:async()=>({data:{values:[[],...(globalThis.__ucTestSheet??[])]}})}}})};`,loader:'js'}));}}]});
 dotenv.config({path:path.join(root,'artifacts/api-server/.env.server'),quiet:true});
 await import(pathToFileURL(output).href);
}finally{await fs.rm(output,{force:true});}
