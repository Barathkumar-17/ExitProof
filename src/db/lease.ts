export class StaleLease extends Error {
  constructor() { super("Lease expired, replaced or no longer eligible"); }
}
