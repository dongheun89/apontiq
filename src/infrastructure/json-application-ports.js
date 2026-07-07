import * as store from "../store.js";
import { config } from "../config.js";
import { emailProviderEnabled, sendEmailViaProvider } from "../email.js";
import { formatReviewWithAI } from "../llm.js";

export function createJsonApplicationPorts() {
  return {
    storage: {
      driver: "json",
      health: () => ({ ok: true, storage: "json-file" }),
    },
    auth: {
      secret: store.secret,
      findUser: store.findUser,
    },
    reviews: {
      list: store.listReviews,
      listForViewer: store.reviewsForViewer,
      find: store.findReview,
      create: store.createReview,
      update: store.updateReview,
      delete: store.deleteReview,
    },
    viewers: {
      find: store.findUser,
      findByEmail: store.findUserByEmail,
      list: store.listViewers,
      create: store.createUser,
      delete: store.deleteUser,
    },
    assignments: {
      listForReview: store.assigneesFor,
      set: store.setAssignments,
    },
    findingStatus: {
      statesForReview: store.findingStatesFor,
      historyForReview: store.findingStatusHistoryFor,
      set: store.setFindingStatus,
    },
    findingComments: {
      listForReview: store.findingCommentsFor,
      add: store.addFindingComment,
    },
    magicLinks: {
      activeForUser: store.activeMagicLinksForUser,
      listForUser: store.listMagicLinksForUser,
      create: store.createMagicLink,
      revoke: store.revokeMagicLink,
      consume: store.consumeMagicLink,
    },
    settings: {
      get: store.getSettings,
      set: store.setSettings,
    },
    ai: {
      enabled: () => !!config.llmApiKey,
      model: () => config.llmModel,
      formatReview: formatReviewWithAI,
    },
    email: {
      enabled: emailProviderEnabled,
      subject: () => config.emailSubject,
      send: sendEmailViaProvider,
    },
    i18n: {
      locale: () => config.appLocale,
    },
  };
}

export function createJsonApplicationRuntime() {
  store.load();
  const seeded = store.seedAdmin();
  return {
    ports: createJsonApplicationPorts(),
    seeded,
    close: async () => {},
  };
}
