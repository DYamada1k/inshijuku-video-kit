import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {run} from './common.ts';

export function verifyVideo(file: string, format = {width: 1920, height: 1080, fps: 24}, expectedFrames?: number) {
  const info = JSON.parse(run('ffprobe', ['-v','error','-show_streams','-show_format','-of','json',file]));
  const video = info.streams.find((s: {codec_type: string}) => s.codec_type === 'video');
  const audio = info.streams.find((s: {codec_type: string}) => s.codec_type === 'audio');
  if (!video || !audio || video.codec_name !== 'h264' || audio.codec_name !== 'aac' ||
      video.width !== format.width || video.height !== format.height || video.r_frame_rate !== format.fps + '/1' ||
      (expectedFrames !== undefined && Number(video.nb_frames) !== expectedFrames) ||
      Math.abs(Number(video.duration) - Number(audio.duration)) > 0.1)
    throw new Error('映像・音声の出力仕様が一致しません');
  run('ffmpeg', ['-v','error','-xerror','-i',file,'-map','0:v:0','-map','0:a:0','-f','null','-']);
  return {width: video.width, height: video.height, fps: format.fps, frames: Number(video.nb_frames),
    durationSeconds: Number(info.format.duration), decode: 'passed'};
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (!process.argv[2]) throw new Error('使い方: npm run verify -- <MP4>');
  console.log(verifyVideo(resolve(process.argv[2])));
}
