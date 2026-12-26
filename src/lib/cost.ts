/** Long-run stock index return per month (about 10% a year), used only as a yardstick. */
export const INDEX_MONTHLY = 0.008

export interface Cost {
  yearlyFee: number
  /** Monthly return needed on the stake just to pay the fee. */
  hurdle: number
  /** Share of the money put in that a year of fees takes. */
  yearlyShare: number
  /** Share of the claimed profit the fee takes if the claim is entirely true. null when no monthly return is claimed. */
  shareOfClaim: number | null
}

/** What a subscription costs against the money it is used on. null unless both are positive. */
export function costOf(fee: number, stake: number, claimedMonthly: number | null): Cost | null {
  if (!(fee > 0) || !(stake > 0)) return null
  const hurdle = fee / stake
  return {
    yearlyFee: fee * 12,
    hurdle,
    yearlyShare: (fee * 12) / stake,
    shareOfClaim: claimedMonthly !== null && claimedMonthly > 0 ? hurdle / claimedMonthly : null,
  }
}
