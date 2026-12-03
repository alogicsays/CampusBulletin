import { randomUUID } from 'node:crypto';

export const STATUSES = ['DRAFT', 'SCHEDULED', 'PUBLISHED', 'EXPIRED', 'CANCELLED'];
export const iso = (value) => value ? new Date(value).toISOString() : undefined;
export const dueStatus = (publishNow, publishAt) => publishNow || new Date(publishAt) <= new Date() ? 'PUBLISHED' : 'SCHEDULED';

export function validateNotice(input, { partial = false } = {}) {
  const errors = [];
  if (!partial || input.title !== undefined) {
    if (!input.title?.trim() || input.title.trim().length > 160) errors.push('Title is required and must be 160 characters or fewer.');
  }
  if (!partial || input.description !== undefined) {
    if (!input.description?.trim() || input.description.trim().length > 5000) errors.push('Description is required and must be 5000 characters or fewer.');
  }
  if ((!partial || input.department !== undefined) && !input.department?.trim()) errors.push('Department is required.');
  if ((!partial || input.category !== undefined) && !input.category?.trim()) errors.push('Category is required.');
  for (const key of ['publishAt', 'expiresAt']) if (input[key] && Number.isNaN(new Date(input[key]).getTime())) errors.push(`${key} must be a valid date.`);
  if (input.publishAt && input.expiresAt && new Date(input.expiresAt) <= new Date(input.publishAt)) errors.push('Expiry must be after publication time.');
  return errors;
}

export function makeNotice(input, attachment) {
  const now = new Date().toISOString();
  const status = dueStatus(input.publishNow === true || input.publishNow === 'true', input.publishAt || now);
  return {
    noticeId: randomUUID(), title: input.title.trim(), description: input.description.trim(),
    department: input.department.trim(), category: input.category.trim(),
    createdAt: now, updatedAt: now, publishAt: status === 'PUBLISHED' ? now : iso(input.publishAt),
    expiresAt: iso(input.expiresAt), status, notificationSent: false,
    attachment: attachment ? { name: attachment.originalname, type: attachment.mimetype, size: attachment.size, fileKey: attachment.fileKey } : null
  };
}
