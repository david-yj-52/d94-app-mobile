import { File } from 'expo-file-system';
import axios from 'axios';

import { completeStudyUpload, putStudyUploadPart, startStudyUpload } from './api';
import { missingParts, type StudyDocument } from './logic';

/**
 * UMD 본문 상한(1MB) 때문에 서버가 정한 partSize(768KB)로 잘라 순차 업로드(조각 실패 시 1회 재시도) → complete.
 * 누락 조각 응답(missing=…)이면 그 조각만 다시 보내고 한 번 더. (d94-web useUploadStudyDocument 와 같은 규칙)
 */
export async function uploadPdf(uri: string, name: string, onProgress: (p: number) => void): Promise<StudyDocument> {
  const file = new File(uri);
  const size = file.size;
  const { uploadId, partSize, partCount } = await startStudyUpload(name, size);

  const sendPart = async (n: number) => {
    const bytes = await file.slice((n - 1) * partSize, n * partSize).arrayBuffer();
    try {
      await putStudyUploadPart(uploadId, n, bytes);
    } catch {
      await putStudyUploadPart(uploadId, n, bytes);
    }
  };

  for (let n = 1; n <= partCount; n++) {
    await sendPart(n);
    onProgress(n / partCount);
  }
  try {
    return await completeStudyUpload(uploadId);
  } catch (e) {
    const missing = missingParts(axios.isAxiosError(e) ? (e.response?.data?.message ?? '') : '');
    if (missing.length === 0) throw e;
    for (const n of missing) await sendPart(n);
    return completeStudyUpload(uploadId);
  }
}
