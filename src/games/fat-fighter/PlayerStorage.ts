import { CAMPAIGN_KEY } from './Campaign';

let accountId: string | null = null;
export function setPlayerProfile(id: string | null): void { accountId = id; }
export function profileStorageKey(key: string): string {
  return accountId ? `${key}.account.${accountId}` : key;
}
export function activeCampaignKey(): string { return profileStorageKey(CAMPAIGN_KEY); }
