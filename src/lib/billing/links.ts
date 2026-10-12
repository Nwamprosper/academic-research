export const PRICING_HREF = "/pricing";
/** Older links to the plans page now open the pricing page. */
export const PLANS_HREF = PRICING_HREF;
export const BILLING_HREF = "/account/billing";
export const WALLET_HREF = "/account/wallet";
export const GROUPS_HREF = "/account/groups";
export const checkoutHref = (packageIds: string[]) => `/checkout?items=${encodeURIComponent(packageIds.join(","))}`;
