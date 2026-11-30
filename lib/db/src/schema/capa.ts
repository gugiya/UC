import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const capaImportBatches = pgTable(
  "capa_import_batches",
  {
    id: serial("id").primaryKey(),
    fileName: text("file_name").notNull(),
    fileHash: text("file_hash").notNull(),
    rowCount: integer("row_count").notNull(),
    dateFrom: date("date_from"),
    dateTo: date("date_to"),
    importedAt: timestamp("imported_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("capa_import_batches_file_hash_uidx").on(
      table.fileHash,
    ),
    index("capa_import_batches_imported_at_idx").on(
      table.importedAt,
    ),
  ],
);

export const capaWorkEntries = pgTable(
  "capa_work_entries",
  {
    id: serial("id").primaryKey(),
    batchId: integer("batch_id")
      .notNull()
      .references(() => capaImportBatches.id, {
        onDelete: "cascade",
      }),
    sourceRow: integer("source_row").notNull(),

    projectCode: text("project_code"),
    customer: text("customer").notNull(),
    workDate: date("work_date"),
    person: text("person").notNull(),
    projectType: text("project_type"),
    constructionType: text("construction_type"),
    inputType: text("input_type"),
    module: text("module"),
    workDetail: text("work_detail"),
    effortMd: numeric("effort_md", {
      precision: 8,
      scale: 2,
    }),

    rawData: jsonb("raw_data")
      .$type<Record<string, unknown>>()
      .notNull(),

    manualCategory: text(
      "manual_category",
    ),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("capa_work_entries_batch_row_uidx").on(
      table.batchId,
      table.sourceRow,
    ),
    index("capa_work_entries_batch_idx").on(table.batchId),
    index("capa_work_entries_person_date_idx").on(
      table.person,
      table.workDate,
    ),
    index("capa_work_entries_customer_person_idx").on(
      table.customer,
      table.person,
    ),
  ],
);

export const capaPeriodSettings = pgTable(
  "capa_period_settings",
  {
    week: text("week").primaryKey(),
    businessDays: numeric(
      "business_days",
      {
        precision: 5,
        scale: 1,
      },
    )
      .default("5")
      .notNull(),
    isClosed: boolean("is_closed")
      .default(false)
      .notNull(),
    closedAt: timestamp("closed_at", {
      withTimezone: true,
    }),
    updatedAt: timestamp(
      "updated_at",
      {
        withTimezone: true,
      },
    )
      .defaultNow()
      .notNull(),
  },
);

export const capaCalculationSecurity =
  pgTable(
    "capa_calculation_security",
    {
      id:
        integer("id")
          .primaryKey()
          .default(1),
      passwordSalt:
        text("password_salt")
          .notNull(),
      passwordHash:
        text("password_hash")
          .notNull(),
      updatedAt:
        timestamp(
          "updated_at",
          {
            withTimezone: true,
          },
        )
          .defaultNow()
          .notNull(),
    },
  );

export const capaCalculationVersions =
  pgTable(
    "capa_calculation_versions",
    {
      id:
        serial("id").primaryKey(),
      version:
        integer("version").notNull(),
      effectiveFromWeek:
        text("effective_from_week"),
      dailyStandardEffort:
        numeric(
          "daily_standard_effort",
          {
            precision: 6,
            scale: 2,
          },
        )
          .default("2")
          .notNull(),
      shortDistanceWeight:
        numeric(
          "short_distance_weight",
          {
            precision: 6,
            scale: 2,
          },
        )
          .default("1")
          .notNull(),
      mediumDistanceWeight:
        numeric(
          "medium_distance_weight",
          {
            precision: 6,
            scale: 2,
          },
        )
          .default("1.5")
          .notNull(),
      longDistanceWeight:
        numeric(
          "long_distance_weight",
          {
            precision: 6,
            scale: 2,
          },
        )
          .default("2")
          .notNull(),
      distanceCategories:
        jsonb("distance_categories")
          .$type<string[]>()
          .notNull(),
      standardFormula:
        text("standard_formula")
          .notNull(),
      registeredFormula:
        text("registered_formula")
          .notNull(),
      weightedFormula:
        text("weighted_formula")
          .notNull(),
      capaFormula:
        text("capa_formula")
          .notNull(),
      capaDecimalPlaces:
        integer(
          "capa_decimal_places",
        )
          .default(2)
          .notNull(),
      zeroStandardBehavior:
        text(
          "zero_standard_behavior",
        )
          .default("zero")
          .notNull(),
      changeReason:
        text("change_reason"),
      isActive:
        boolean("is_active")
          .default(true)
          .notNull(),
      createdAt:
        timestamp("created_at", {
          withTimezone: true,
        })
          .defaultNow()
          .notNull(),
    },
    (table) => [
      uniqueIndex(
        "capa_calculation_versions_version_uidx",
      ).on(table.version),
      index(
        "capa_calculation_versions_active_idx",
      ).on(
        table.isActive,
        table.version,
      ),
    ],
  );

export const capaPersonSettings = pgTable(
  "capa_person_settings",
  {
    id: serial("id").primaryKey(),
    week: text("week").notNull(),
    person: text("person").notNull(),
    leaveDays: numeric(
      "leave_days",
      {
        precision: 5,
        scale: 1,
      },
    )
      .default("0")
      .notNull(),
    isClosed: boolean("is_closed")
      .default(false)
      .notNull(),
    closedAt: timestamp("closed_at", {
      withTimezone: true,
    }),
    closedBatchId: integer(
      "closed_batch_id",
    ).references(
      () => capaImportBatches.id,
      {
        onDelete: "set null",
      },
    ),
    calculationVersionId:
      integer(
        "calculation_version_id",
      ).references(
        () =>
          capaCalculationVersions.id,
        {
          onDelete: "set null",
        },
      ),
    updatedAt: timestamp(
      "updated_at",
      {
        withTimezone: true,
      },
    )
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex(
      "capa_person_settings_week_person_uidx",
    ).on(
      table.week,
      table.person,
    ),
    index(
      "capa_person_settings_week_idx",
    ).on(table.week),
  ],
);

export const capaPersonLeaves = pgTable(
  "capa_person_leaves",
  {
    id: serial("id").primaryKey(),
    person: text("person").notNull(),
    leaveDate:
      date("leave_date").notNull(),
    leaveDays:
      numeric("leave_days", {
        precision: 4,
        scale: 1,
      }).notNull(),
    createdAt:
      timestamp("created_at", {
        withTimezone: true,
      })
        .defaultNow()
        .notNull(),
    updatedAt:
      timestamp("updated_at", {
        withTimezone: true,
      })
        .defaultNow()
        .notNull(),
  },
  (table) => [
    uniqueIndex(
      "capa_person_leaves_person_date_uidx",
    ).on(
      table.person,
      table.leaveDate,
    ),
    index(
      "capa_person_leaves_date_idx",
    ).on(table.leaveDate),
    index(
      "capa_person_leaves_person_idx",
    ).on(table.person),
  ],
);

export const capaHolidays = pgTable(
  "capa_holidays",
  {
    holidayDate:
      date("holiday_date")
        .primaryKey(),
    name:
      text("name").notNull(),
    isActive:
      boolean("is_active")
        .default(true)
        .notNull(),
    createdAt:
      timestamp("created_at", {
        withTimezone: true,
      })
        .defaultNow()
        .notNull(),
    updatedAt:
      timestamp("updated_at", {
        withTimezone: true,
      })
        .defaultNow()
        .notNull(),
  },
);

