-- New package prices (kobo); only rows still at the old default are changed.
UPDATE "PackageConfig" SET "priceMinor" = 500000, "updatedAt" = NOW() WHERE "id" = 'siwes' AND "priceMinor" = 700000;
UPDATE "PackageConfig" SET "priceMinor" = 700000, "updatedAt" = NOW() WHERE "id" = 'seminar' AND "priceMinor" = 1000000;
UPDATE "PackageConfig" SET "priceMinor" = 1000000, "updatedAt" = NOW() WHERE "id" = 'project' AND "priceMinor" = 1500000;
