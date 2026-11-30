import {join} from 'node:path';
import {json, root} from './common.ts';
import {loadReview} from './verify-approval.ts';

export function currentReview() {
  const pointer = json(join(root, 'work', 'current-review.json')) as {
    videoId: string; revision: string; reviewHash: string;
  };
  const entry = loadReview(pointer.videoId, pointer.revision);
  if (pointer.reviewHash !== entry.reviewHash) throw new Error('提出済みの台本と一致しません');
  return entry;
}
