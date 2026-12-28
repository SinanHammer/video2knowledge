export type CanonicalizationErrorCode =
  | 'EMPTY_INPUT'
  | 'INVALID_BVID'
  | 'INVALID_EPISODE'
  | 'UNSUPPORTED_HOST'
  | 'UNSUPPORTED_SHORT_LINK'
  | 'UNSUPPORTED_URL_PATH';

export interface CanonicalVideoReference {
  canonicalUrl: string;
  bvid: string;
  episodeNumber: number;
}

export type CanonicalizationResult =
  | { ok: true; value: CanonicalVideoReference }
  | { ok: false; code: CanonicalizationErrorCode; message: string };

export type VideoInputAnalysis =
  | {
      ok: true;
      bvid: string;
      episodeNumber: number;
      episodeSpecified: boolean;
    }
  | { ok: false; code: CanonicalizationErrorCode; message: string };

export interface VideoPartOption {
  episodeNumber: number;
  title: string;
  durationSeconds: number;
}

export interface MultiPartSelection {
  bvid: string;
  videoTitle: string;
  pages: VideoPartOption[];
}
