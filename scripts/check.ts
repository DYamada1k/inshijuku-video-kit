import {checkLocal, voice} from './environment.ts';

console.log({...checkLocal(), voicevox: await (await voice('/version')).json()});
