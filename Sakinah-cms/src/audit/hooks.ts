import { errors } from '@strapi/utils';
import {
  RESERVATION_UID,
  UNIT_UID,
  assertReservable,
  reservationHoldHours,
  syncUnitAvailability,
  unitDocumentId,
} from './reservation-rules';

const { ApplicationError } = errors;

const LEAD_UID = 'api::lead.lead';
const ACTIVITY_UID = 'api::activity-log.activity-log';
const HISTORY_UID = 'api::reservation-history.reservation-history';
const PRICE_UID = 'api::unit-price-history.unit-price-history';

type Ctx = { uid: string; action: string; params: any };
type Next = () => Promise<any>;

/** Name of whoever made the change: the signed-in admin's email, or "system" for jobs and public API calls. */
function currentActor(strapi: any): string {
  const user = strapi.requestContext?.get?.()?.state?.user;
  return user?.email ?? user?.username ?? 'system';
}

async function logActivity(
  strapi: any,
  entry: { action: string; entityType?: string; entityId?: string; summary: string; actor: string; meta?: unknown },
) {
  await strapi.documents(ACTIVITY_UID).create({
    data: { ...entry, occurredAt: new Date().toISOString() },
  });
}

/** Every write to reservations (admin panel, API, or cron job) goes through here. */
async function reservationWrite(strapi: any, ctx: Ctx, next: Next) {
  const isCreate = ctx.action === 'create';
  const params = ctx.params ?? {};
  const data = params.data ?? {};
  const actor = currentActor(strapi);

  const existing = isCreate
    ? null
    : await strapi.documents(RESERVATION_UID).findOne({ documentId: params.documentId, populate: ['unit'] });
  if (!isCreate && !existing) {
    throw new ApplicationError('Reservation not found');
  }

  const unitId = unitDocumentId(data.unit) ?? existing?.unit?.documentId;
  if (!unitId) {
    throw new ApplicationError('A reservation must be linked to a unit');
  }

  const nextStatus = (data.status ?? existing?.status ?? 'pending') as
    | 'pending'
    | 'confirmed'
    | 'cancelled'
    | 'expired';
  const prevStatus = existing?.status ?? 'none';
  const unitChanged = !isCreate && existing?.unit?.documentId !== unitId;
  const statusChanged = prevStatus !== nextStatus;
  const mustValidate = isCreate || unitChanged || statusChanged;

  if (mustValidate) {
    await assertReservable(strapi, unitId, nextStatus, params.documentId);
  }

  // Pending holds get an expiry time so the cron job can release the unit.
  if (nextStatus === 'pending' && !data.expiresAt && !existing?.expiresAt) {
    params.data = {
      ...data,
      expiresAt: new Date(Date.now() + reservationHoldHours() * 60 * 60 * 1000).toISOString(),
    };
  }

  const result = await next();
  const reservationId = result?.documentId ?? params.documentId;

  if (isCreate || statusChanged) {
    await strapi.documents(HISTORY_UID).create({
      data: {
        reservationRef: reservationId,
        customerName: result?.customerName ?? data.customerName ?? existing?.customerName,
        unit: { connect: [{ documentId: unitId }] },
        fromStatus: prevStatus,
        toStatus: nextStatus,
        changedBy: actor,
        changedAt: new Date().toISOString(),
      },
    });
    await logActivity(strapi, {
      action: isCreate ? 'reservation.created' : 'reservation.status_changed',
      entityType: 'reservation',
      entityId: reservationId,
      summary: `Reservation ${prevStatus} → ${nextStatus}`,
      actor,
    });
  }

  await syncUnitAvailability(strapi, unitId);
  if (unitChanged && existing?.unit?.documentId) {
    await syncUnitAvailability(strapi, existing.unit.documentId);
  }
  return result;
}

async function reservationDelete(strapi: any, ctx: Ctx, next: Next) {
  const documentId = ctx.params?.documentId;
  const existing = await strapi.documents(RESERVATION_UID).findOne({ documentId, populate: ['unit'] });
  const result = await next();
  if (existing?.unit?.documentId) {
    await syncUnitAvailability(strapi, existing.unit.documentId);
  }
  if (existing) {
    await logActivity(strapi, {
      action: 'reservation.deleted',
      entityType: 'reservation',
      entityId: documentId,
      summary: `Reservation for ${existing.customerName ?? 'unknown customer'} deleted (was ${existing.status})`,
      actor: currentActor(strapi),
    });
  }
  return result;
}

/** Records price changes in Unit Price History instead of overwriting them silently. */
async function unitUpdate(strapi: any, ctx: Ctx, next: Next) {
  const documentId = ctx.params?.documentId;
  const data = ctx.params?.data ?? {};
  const before = await strapi.documents(UNIT_UID).findOne({ documentId });
  const result = await next();
  if (!before || !result) return result;

  const actor = currentActor(strapi);
  const oldPrice = before.price == null ? null : Number(before.price);
  const newPrice = result.price == null ? null : Number(result.price);

  if (data.price !== undefined && oldPrice !== newPrice) {
    if (newPrice !== null) {
      await strapi.documents(PRICE_UID).create({
        data: {
          unit: { connect: [{ documentId }] },
          unitNumber: result.unitNumber,
          oldPrice,
          newPrice,
          currency: result.currency ?? 'EGP',
          changedBy: actor,
          changedAt: new Date().toISOString(),
        },
      });
    }
    await logActivity(strapi, {
      action: 'unit.price_changed',
      entityType: 'unit',
      entityId: documentId,
      summary: `Unit ${result.unitNumber ?? documentId} price ${oldPrice ?? '—'} → ${newPrice ?? '—'} ${result.currency ?? 'EGP'}`,
      actor,
    });
  }

  if (data.availability !== undefined && before.availability !== result.availability) {
    await logActivity(strapi, {
      action: 'unit.availability_changed',
      entityType: 'unit',
      entityId: documentId,
      summary: `Unit ${result.unitNumber ?? documentId} availability ${before.availability} → ${result.availability}`,
      actor,
    });
  }
  return result;
}

/** Logs lead status and agent assignment changes. */
async function leadUpdate(strapi: any, ctx: Ctx, next: Next) {
  const documentId = ctx.params?.documentId;
  const data = ctx.params?.data ?? {};
  const before = await strapi.documents(LEAD_UID).findOne({ documentId });
  const result = await next();
  if (!before || !result) return result;

  const actor = currentActor(strapi);
  if (data.status !== undefined && data.status !== before.status) {
    await logActivity(strapi, {
      action: 'lead.status_changed',
      entityType: 'lead',
      entityId: documentId,
      summary: `Lead ${result.fullName ?? documentId}: ${before.status} → ${result.status}`,
      actor,
    });
  }
  if (data.assignedAgent !== undefined) {
    await logActivity(strapi, {
      action: 'lead.assignment_changed',
      entityType: 'lead',
      entityId: documentId,
      summary: `Lead ${result.fullName ?? documentId} assignment updated`,
      actor,
    });
  }
  return result;
}

/** Registers audit and business-rule hooks on every Document Service write. */
export function registerDocumentHooks(strapi: any) {
  strapi.documents.use(async (ctx: Ctx, next: Next) => {
    if (ctx.uid === RESERVATION_UID) {
      if (ctx.action === 'create' || ctx.action === 'update') {
        return strapi.db.transaction(() => reservationWrite(strapi, ctx, next));
      }
      if (ctx.action === 'delete') {
        return strapi.db.transaction(() => reservationDelete(strapi, ctx, next));
      }
    }
    if (ctx.uid === UNIT_UID && ctx.action === 'update') {
      return unitUpdate(strapi, ctx, next);
    }
    if (ctx.uid === LEAD_UID && ctx.action === 'update') {
      return leadUpdate(strapi, ctx, next);
    }
    return next();
  });
}
