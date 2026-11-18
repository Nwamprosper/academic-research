-- Pro is a fixed NGN 10,000 monthly plan. Clearing the plan id makes `npm run flutterwave:plans`
-- create a new NGN plan; existing subscribers keep renewing on the plan stored on their Subscription.
UPDATE "PackageConfig" SET "currency" = 'NGN', "priceMinor" = 1000000, "processorPlanId" = NULL WHERE "id" = 'intl_pro';
