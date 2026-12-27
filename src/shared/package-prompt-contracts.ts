export interface PackagePromptSuccess {
  ok: true;
  prompt: string;
  chunkId: string;
  chunkCount: number;
}

export interface PackagePromptFailure {
  ok: false;
  code: string;
  message?: string;
}

export type PackagePromptResult = PackagePromptSuccess | PackagePromptFailure;
