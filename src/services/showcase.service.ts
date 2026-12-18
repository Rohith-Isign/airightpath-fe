import api from '@/services/api.service';
import { ENDPOINTS } from '@/config/api.endpoints';
import { ENV } from '@/config/env';
import type { ShowcaseProfile, ShowcaseProfileUpdateRequest } from '@/types/showcase.types';

function resolveMediaUrl(relativeOrAbsolute: string | null): string | null {
  if (!relativeOrAbsolute) return null;
  if (/^https?:\/\//i.test(relativeOrAbsolute)) return relativeOrAbsolute;
  const base = ENV.API_BASE_URL ? ENV.API_BASE_URL.replace(/\/+$/, '') : '';
  return `${base}${relativeOrAbsolute}`;
}

export const showcaseService = {
  async getMyShowcase(): Promise<ShowcaseProfile> {
    const { data } = await api.get<ShowcaseProfile>(ENDPOINTS.SHOWCASE.ME);
    return data;
  },

  async updateMyShowcase(payload: ShowcaseProfileUpdateRequest): Promise<ShowcaseProfile> {
    const { data } = await api.put<ShowcaseProfile>(ENDPOINTS.SHOWCASE.ME, payload);
    return data;
  },

  async uploadMyVideo(video: File): Promise<ShowcaseProfile> {
    const formData = new FormData();
    formData.append('video', video);
    const { data } = await api.post<ShowcaseProfile>(ENDPOINTS.SHOWCASE.MY_VIDEO, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 300_000,
    });
    return data;
  },

  async removeMyVideo(): Promise<ShowcaseProfile> {
    const { data } = await api.delete<ShowcaseProfile>(ENDPOINTS.SHOWCASE.MY_VIDEO);
    return data;
  },

  async getAdminShowcase(email: string): Promise<ShowcaseProfile> {
    const { data } = await api.get<ShowcaseProfile>(ENDPOINTS.SHOWCASE.ADMIN_USER(email));
    return data;
  },

  async updateAdminShowcase(
    email: string,
    payload: ShowcaseProfileUpdateRequest,
  ): Promise<ShowcaseProfile> {
    const { data } = await api.put<ShowcaseProfile>(ENDPOINTS.SHOWCASE.ADMIN_USER(email), payload);
    return data;
  },

  async uploadAdminVideo(email: string, video: File): Promise<ShowcaseProfile> {
    const formData = new FormData();
    formData.append('video', video);
    const { data } = await api.post<ShowcaseProfile>(
      ENDPOINTS.SHOWCASE.ADMIN_USER_VIDEO(email),
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 300_000,
      },
    );
    return data;
  },

  async removeAdminVideo(email: string): Promise<ShowcaseProfile> {
    const { data } = await api.delete<ShowcaseProfile>(ENDPOINTS.SHOWCASE.ADMIN_USER_VIDEO(email));
    return data;
  },

  async publishShowcase(email: string, isPublic: boolean): Promise<ShowcaseProfile> {
    const { data } = await api.put<ShowcaseProfile>(ENDPOINTS.SHOWCASE.ADMIN_PUBLISH(email), {
      isPublic,
    });
    return data;
  },

  async listPublicShowcases(): Promise<ShowcaseProfile[]> {
    const { data } = await api.get<ShowcaseProfile[]>(ENDPOINTS.SHOWCASE.PUBLIC_LIST);
    return Array.isArray(data) ? data : [];
  },

  async getPublicShowcase(slug: string): Promise<ShowcaseProfile> {
    const { data } = await api.get<ShowcaseProfile>(ENDPOINTS.SHOWCASE.PUBLIC(slug));
    return data;
  },

  resolveMediaUrl,
};
