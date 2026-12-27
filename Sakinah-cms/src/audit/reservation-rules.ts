import { errors } from '@strapi/utils';

const { ApplicationError } = errors;

export const RESERVATION_UID = 'api::reservation.reservation';
export const UNIT_UID = 'api::unit.unit';

export type ReservationStatus = 'pending' | 'confirmed' | 'cancelled' | 'expired';

/** Statuses that hold a unit (new holds are blocked on sold units). */
const ACTIVE_STATUSES: ReservationStatus[] = ['pending', 'confirmed'];

/** How long a pending reservation holds a unit before it expires (company policy, configurable). */
export function reservationHoldHours(): number {
  const hours = Number(process.env.RESERVATION_HOLD_HOURS ?? 48);
  return Number.isFinite(hours) && hours > 0 ? hours : 48;
}

export function unitDocumentId(unit: unknown): string | undefined {
  if (!unit) return undefined;
  if (typeof unit === 'string') return unit;
  if (typeof unit === 'object') {
    const value = unit as {
      documentId?: string;
      connect?: Array<{ documentId?: string } | string>;
      set?: Array<{ documentId?: string } | string>;
    };
    if (value.documentId) return value.documentId;
    const linked = value.connect?.[0] ?? value.set?.[0];
    if (typeof linked === 'string') return linked;
    if (linked?.documentId) return linked.documentId;
  }
  return undefined;
}

/** Rules that stop double bookings and reservations on sold units. Runs before any reservation write. */
export async function assertReservable(
  strapi: any,
  unitId: string,
  nextStatus: ReservationStatus,
  currentReservationId?: string,
) {
  const unit = await strapi.documents(UNIT_UID).findOne({ documentId: unitId });
  if (!unit) {
    throw new ApplicationError('Unit not found');
  }
  if (!ACTIVE_STATUSES.includes(nextStatus)) return;

  if (unit.availability === 'sold') {
    throw new ApplicationError('Sold units cannot be reserved');
  }

  if (nextStatus === 'confirmed') {
    const confirmed = await strapi.documents(RESERVATION_UID).findMany({
      filters: {
        status: 'confirmed',
        unit: { documentId: unitId },
        ...(currentReservationId ? { documentId: { $ne: currentReservationId } } : {}),
      },
    });
    if (confirmed.length > 0) {
      throw new ApplicationError('This unit already has a confirmed reservation');
    }
  }
}

/** Sets a unit to reserved while it has a confirmed reservation, otherwise available. Sold units are never changed. */
export async function syncUnitAvailability(strapi: any, unitId: string) {
  const unit = await strapi.documents(UNIT_UID).findOne({ documentId: unitId });
  if (!unit || unit.availability === 'sold') return;

  const confirmed = await strapi.documents(RESERVATION_UID).findMany({
    filters: {
      status: 'confirmed',
      unit: { documentId: unitId },
    },
  });

  const next = confirmed.length > 0 ? 'reserved' : 'available';
  if (unit.availability === next) return;

  await strapi.documents(UNIT_UID).update({
    documentId: unitId,
    data: { availability: next },
  });
}

/** Marks pending reservations whose expiresAt has passed as expired. Returns how many were expired. */
export async function expireDueReservations(strapi: any): Promise<number> {
  const due = await strapi.documents(RESERVATION_UID).findMany({
    filters: {
      status: 'pending',
      expiresAt: { $lt: new Date().toISOString() },
    },
    fields: ['documentId'],
  });

  for (const reservation of due) {
    await strapi.documents(RESERVATION_UID).update({
      documentId: reservation.documentId,
      data: { status: 'expired' },
    });
  }
  return due.length;
}
