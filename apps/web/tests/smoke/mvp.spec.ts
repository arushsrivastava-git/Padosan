import { expect, test, type Page, type Route } from "@playwright/test";

type AuthUser = {
  id: string;
  phone: string;
  name: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  neighborhoodId: string | null;
  neighborhoodVerifiedAt: string | null;
  neighborhoodVerificationMethod: "PINCODE" | "LOCATION" | "INVITE_CODE" | null;
  neighborhood: NeighborhoodSummary | null;
  role: string;
  createdAt: string;
};

type NeighborhoodSummary = {
  id: string;
  name: string;
  slug: string;
  city: string;
  district: string | null;
  state: string;
  country: string;
  pincode: string | null;
  centerLat: number | null;
  centerLng: number | null;
};

type FeedItem = {
  id: string;
  title: string | null;
  body?: string;
  bodyPreview: string;
  type: "GENERAL" | "ALERT" | "RECOMMENDATION" | "MARKETPLACE" | "EVENT" | "POLL";
  imageUrls: string[];
  commentCount: number;
  pinnedUntil: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
  };
  isOwnPost?: boolean;
};

type CommentItem = {
  id: string;
  body: string;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
  author: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
  };
  isOwnComment?: boolean;
};

const authTokens = {
  accessToken: "web-smoke-access-token",
  refreshToken: "web-smoke-refresh-token",
  tokenType: "Bearer",
  accessTokenExpiresInSeconds: 900,
  refreshTokenExpiresInSeconds: 2_592_000,
};

const neighborhood: NeighborhoodSummary = {
  id: "neighborhood-1",
  name: "Indiranagar",
  slug: "indiranagar-bengaluru",
  city: "Bengaluru",
  district: "Bengaluru Urban",
  state: "Karnataka",
  country: "IN",
  pincode: "560038",
  centerLat: 12.9784,
  centerLng: 77.6408,
};

const userWithoutNeighborhood: AuthUser = {
  id: "user-without-neighborhood",
  phone: "+919876543210",
  name: null,
  displayName: "Asha",
  avatarUrl: null,
  bio: null,
  neighborhoodId: null,
  neighborhoodVerifiedAt: null,
  neighborhoodVerificationMethod: null,
  neighborhood: null,
  role: "USER",
  createdAt: "2026-05-15T12:00:00.000Z",
};

const userWithNeighborhood: AuthUser = {
  ...userWithoutNeighborhood,
  id: "user-with-neighborhood",
  neighborhoodId: neighborhood.id,
  neighborhoodVerifiedAt: "2026-05-15T12:00:00.000Z",
  neighborhoodVerificationMethod: "PINCODE",
  neighborhood,
};

const baseFeedItems: FeedItem[] = [
  feedItem({
    id: "post-alert",
    title: "Water supply update",
    body: "Water pressure is low near 12th Main until 6 PM. Carry a bucket if you need extra.",
    bodyPreview: "Water pressure is low near 12th Main until 6 PM.",
    type: "ALERT",
    createdAt: "2026-05-15T12:00:00.000Z",
    isOwnPost: true,
  }),
  feedItem({
    id: "post-event",
    title: "Park cleanup",
    body: "Residents are meeting by the park gate this evening.",
    bodyPreview: "Residents are meeting by the park gate this evening.",
    type: "EVENT",
    createdAt: "2026-05-15T11:00:00.000Z",
  }),
  feedItem({
    id: "post-general",
    title: "Fresh mangoes nearby",
    body: "The fruit cart near the metro has good Alphonso mangoes today.",
    bodyPreview: "The fruit cart near the metro has good Alphonso mangoes today.",
    type: "GENERAL",
    createdAt: "2026-05-15T10:00:00.000Z",
  }),
];

test("login flow reaches the neighborhood picker", async ({ page }) => {
  await mockApi(page, {
    verifyUser: userWithoutNeighborhood,
    meUser: null,
    neighborhoods: [],
  });

  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Padosan" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Join now" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create account" })).toBeVisible();
  await page.getByRole("button", { name: "Sign in" }).first().click();

  await expect(page.getByRole("heading", { name: "Sign in with phone" })).toBeVisible();
  await page.getByLabel("Mobile number").fill("+91 98765 43210");
  await page.getByRole("button", { name: "Send code" }).click();

  await expect(page.getByLabel("Verification code")).toBeVisible();
  await page.getByLabel("Verification code").fill("123456");
  await page.getByRole("button", { name: "Verify and continue" }).click();

  await expect(page.getByRole("heading", { name: "Find your neighborhood" })).toBeVisible();
});

test("sign in request errors render inline without a runtime crash", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.route("**/api/auth/otp/request", async (route) => {
    await fulfillJson(route, 503, {
      error: { code: "OTP_UNAVAILABLE", message: "SMS provider is unavailable." },
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).first().click();
  await page.getByLabel("Mobile number").fill("+91 98765 43210");
  await page.getByRole("button", { name: "Send code" }).click();

  await expect(page.getByText("SMS provider is unavailable.")).toBeVisible();
  await expect.poll(() => pageErrors.length).toBe(0);
});

test("empty neighborhood state renders without feed controls", async ({ page }) => {
  await seedSession(page);
  await mockApi(page, {
    meUser: userWithoutNeighborhood,
    neighborhoods: [],
  });

  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Find your neighborhood" })).toBeVisible();
  await expect(page.getByText("No matching mohallas loaded yet.")).toBeVisible();
  await expect(page.getByLabel("Post body")).toHaveCount(0);
});

test("feed renders loaded posts for a verified neighborhood", async ({ page }) => {
  await seedSession(page);
  await mockApi(page, {
    meUser: userWithNeighborhood,
    feedItems: baseFeedItems,
  });

  await page.goto("/");

  await expect(page.getByText("Water supply update").first()).toBeVisible();
  await expect(page.getByText("Park cleanup").first()).toBeVisible();
  await expect(page.getByText("Neighborhood snapshot")).toBeVisible();
});

test("create post publishes and prepends the new item", async ({ page }) => {
  await seedSession(page);
  await mockApi(page, {
    meUser: userWithNeighborhood,
    feedItems: baseFeedItems,
  });

  await page.goto("/");

  await page.getByLabel("Post body").fill("Street light fixed near the temple gate.");
  await page.getByLabel("Optional post title").fill("Street light fixed");
  await page.getByLabel("Type").selectOption("GENERAL");
  await page.getByRole("button", { name: "Post" }).click();

  await expect(page.getByText("Street light fixed").first()).toBeVisible();
  await expect(page.getByText("Street light fixed near the temple gate.").first()).toBeVisible();
});

test("feed filters request and render the selected post type", async ({ page }) => {
  await seedSession(page);
  const api = await mockApi(page, {
    meUser: userWithNeighborhood,
    feedItems: baseFeedItems,
  });

  await page.goto("/");
  await expect(page.getByText("Park cleanup").first()).toBeVisible();

  await page.getByRole("button", { name: "Heads up" }).click();

  await expect.poll(() => api.feedRequests).toContainEqual("ALERT");
  await expect(page.getByText("Water supply update").first()).toBeVisible();
  await expect(page.getByText("Park cleanup")).toHaveCount(0);
});

test("profile edit and neighborhood change entry point render", async ({ page }) => {
  await seedSession(page);
  await mockApi(page, {
    meUser: userWithNeighborhood,
    feedItems: baseFeedItems,
  });

  await page.goto("/");

  await page.getByLabel("Display name").first().fill("Asha Updated");
  await page.getByRole("button", { name: "Save profile" }).first().click();
  await expect(page.getByText("Profile saved.").first()).toBeVisible();

  await page.getByRole("button", { name: "Change area" }).first().click();
  await expect(page.getByRole("heading", { name: "Change neighborhood" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Find your neighborhood" })).toBeVisible();
});

test("profile menu routes to profile and account settings pages", async ({ page }) => {
  await seedSession(page);
  await mockApi(page, {
    meUser: userWithNeighborhood,
    feedItems: baseFeedItems,
  });

  await page.goto("/");

  await page.getByLabel("Open profile menu").click();
  await page.getByRole("menuitem", { name: "Profile" }).click();

  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole("heading", { name: "Profile" }).first()).toBeVisible();

  await page.getByLabel("Open profile menu").click();
  await page.getByRole("menuitem", { name: "Account settings" }).click();

  await expect(page).toHaveURL(/\/account-settings$/);
  await expect(page.getByRole("heading", { name: "Account settings" }).first()).toBeVisible();
});

test("post detail supports comments and own-post edit", async ({ page }) => {
  await seedSession(page);
  await mockApi(page, {
    meUser: userWithNeighborhood,
    feedItems: baseFeedItems,
  });

  await page.goto("/");

  await page.getByRole("button", { name: "Join charcha" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Post details" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Carry a bucket if you need extra.")).toBeVisible();

  await dialog.getByLabel("Add comment").fill("Thanks for the update.");
  await dialog.getByRole("button", { name: "Comment" }).click();
  await expect(dialog.getByText("Thanks for the update.")).toBeVisible();

  await dialog.getByRole("button", { name: "Edit" }).click();
  await dialog.getByLabel("Title").fill("Water update edited");
  await dialog.getByLabel("Body").fill("Water pressure is normal again.");
  await dialog.getByRole("button", { name: "Save changes" }).click();

  await expect(dialog.getByText("Post updated.")).toBeVisible();
  await expect(dialog.getByText("Water pressure is normal again.")).toBeVisible();
});

function feedItem(
  input: Pick<FeedItem, "id" | "title" | "bodyPreview" | "type" | "createdAt"> &
    Partial<Pick<FeedItem, "body" | "isOwnPost">>,
): FeedItem {
  return {
    ...input,
    body: input.body ?? input.bodyPreview,
    imageUrls: [],
    commentCount: 0,
    pinnedUntil: null,
    expiresAt: null,
    updatedAt: input.createdAt,
    author: {
      id: "author-1",
      displayName: "Asha",
      avatarUrl: null,
    },
    isOwnPost: input.isOwnPost ?? false,
  };
}

async function seedSession(page: Page) {
  await page.addInitScript((tokens) => {
    window.localStorage.setItem("padosan.auth.accessToken", tokens.accessToken);
    window.localStorage.setItem("padosan.auth.refreshToken", tokens.refreshToken);
    window.localStorage.setItem("padosan.auth.tokenType", tokens.tokenType);
    window.localStorage.setItem("padosan.device.id", "web-smoke-device-id");
  }, authTokens);
}

async function mockApi(
  page: Page,
  options: {
    meUser?: AuthUser | null;
    verifyUser?: AuthUser;
    neighborhoods?: NeighborhoodSummary[];
    feedItems?: FeedItem[];
  },
) {
  const state = {
    feedItems: [...(options.feedItems ?? [])],
    feedRequests: [] as Array<string | null>,
    commentsByPostId: new Map<string, CommentItem[]>(),
    meUser: options.meUser ?? null,
  };

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();

    if (method === "OPTIONS") {
      await route.fulfill({ status: 204 });
      return;
    }

    if (method === "POST" && url.pathname === "/api/auth/otp/request") {
      await fulfillJson(route, 202, {
        message: "If this phone number can receive OTPs, a verification code has been sent.",
        expiresInSeconds: 300,
      });
      return;
    }

    if (method === "POST" && url.pathname === "/api/auth/otp/verify") {
      await fulfillJson(route, 200, {
        user: options.verifyUser ?? options.meUser ?? userWithNeighborhood,
        tokens: authTokens,
      });
      return;
    }

    if (method === "GET" && url.pathname === "/api/auth/me") {
      if (!state.meUser) {
        await fulfillJson(route, 401, {
          error: { code: "MISSING_TOKEN", message: "Authorization token is required." },
        });
        return;
      }

      await fulfillJson(route, 200, { user: state.meUser });
      return;
    }

    if (method === "PATCH" && url.pathname === "/api/auth/me") {
      const payload = request.postDataJSON() as Partial<AuthUser>;
      state.meUser = {
        ...(state.meUser ?? userWithNeighborhood),
        ...payload,
      };
      await fulfillJson(route, 200, { user: state.meUser });
      return;
    }

    if (method === "POST" && url.pathname === "/api/auth/phone-change/request") {
      await fulfillJson(route, 202, {
        message: "If this phone number can receive OTPs, a verification code has been sent.",
        expiresInSeconds: 300,
      });
      return;
    }

    if (method === "POST" && url.pathname === "/api/auth/phone-change/verify") {
      const payload = request.postDataJSON() as { phone: string };
      state.meUser = {
        ...(state.meUser ?? userWithNeighborhood),
        phone: payload.phone,
      };
      await fulfillJson(route, 200, { user: state.meUser });
      return;
    }

    if (method === "POST" && url.pathname === "/api/auth/logout") {
      await route.fulfill({ status: 204 });
      return;
    }

    if (method === "GET" && url.pathname === "/api/neighborhoods") {
      await fulfillJson(route, 200, {
        items: (options.neighborhoods ?? [neighborhood]).map((item) => ({
          ...item,
          memberCount: item.id === neighborhood.id ? 24 : 0,
        })),
      });
      return;
    }

    if (method === "GET" && url.pathname === "/api/feed") {
      const type = url.searchParams.get("type");
      state.feedRequests.push(type);
      const items = type
        ? state.feedItems.filter((item) => item.type === type)
        : state.feedItems;

      await fulfillJson(route, 200, {
        items,
        pageInfo: {
          hasNextPage: false,
          nextCursor: null,
          limit: Number(url.searchParams.get("limit") ?? 15),
        },
      });
      return;
    }

    if (method === "POST" && url.pathname === "/api/feed") {
      const payload = request.postDataJSON() as {
        title?: string | null;
        body: string;
        type?: FeedItem["type"];
      };
      const createdAt = new Date().toISOString();
      const item = feedItem({
        id: `post-created-${state.feedItems.length + 1}`,
        title: payload.title ?? null,
        bodyPreview: payload.body,
        type: payload.type ?? "GENERAL",
        createdAt,
      });

      state.feedItems.unshift(item);
      await fulfillJson(route, 201, { item });
      return;
    }

    const commentsMatch = url.pathname.match(/^\/api\/feed\/([^/]+)\/comments$/);
    if (commentsMatch && method === "GET") {
      await fulfillJson(route, 200, {
        items: state.commentsByPostId.get(commentsMatch[1]) ?? [],
      });
      return;
    }

    if (commentsMatch && method === "POST") {
      const postId = commentsMatch[1];
      const payload = request.postDataJSON() as { body: string; parentCommentId?: string };
      const comment: CommentItem = {
        id: `comment-${(state.commentsByPostId.get(postId) ?? []).length + 1}`,
        body: payload.body,
        parentId: payload.parentCommentId ?? null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        author: {
          id: state.meUser?.id ?? "user-with-neighborhood",
          displayName: state.meUser?.displayName ?? "Asha",
          avatarUrl: null,
        },
        isOwnComment: true,
      };

      state.commentsByPostId.set(postId, [...(state.commentsByPostId.get(postId) ?? []), comment]);
      state.feedItems = state.feedItems.map((item) =>
        item.id === postId ? { ...item, commentCount: item.commentCount + 1 } : item,
      );
      await fulfillJson(route, 201, { item: comment });
      return;
    }

    const reportMatch = url.pathname.match(/^\/api\/feed\/([^/]+)\/report$/);
    if (reportMatch && method === "POST") {
      await fulfillJson(route, 202, {
        report: {
          id: "report-1",
          createdAt: new Date().toISOString(),
        },
      });
      return;
    }

    const postMatch = url.pathname.match(/^\/api\/feed\/([^/]+)$/);
    if (postMatch && method === "GET") {
      const post = state.feedItems.find((item) => item.id === postMatch[1]);

      if (!post) {
        await fulfillJson(route, 404, {
          error: { code: "POST_NOT_FOUND", message: "Post was not found." },
        });
        return;
      }

      await fulfillJson(route, 200, {
        item: {
          ...post,
          body: post.body ?? post.bodyPreview,
        },
      });
      return;
    }

    if (postMatch && method === "PATCH") {
      const postId = postMatch[1];
      const payload = request.postDataJSON() as Partial<FeedItem> & { body?: string };
      const updatedAt = new Date().toISOString();
      let updatedPost: FeedItem | null = null;

      state.feedItems = state.feedItems.map((item) => {
        if (item.id !== postId) {
          return item;
        }

        updatedPost = {
          ...item,
          ...payload,
          body: payload.body ?? item.body,
          bodyPreview: payload.body ?? payload.bodyPreview ?? item.bodyPreview,
          updatedAt,
        };
        return updatedPost;
      });

      if (!updatedPost) {
        await fulfillJson(route, 404, {
          error: { code: "POST_NOT_FOUND", message: "Post was not found." },
        });
        return;
      }

      await fulfillJson(route, 200, { item: updatedPost });
      return;
    }

    if (postMatch && method === "DELETE") {
      state.feedItems = state.feedItems.filter((item) => item.id !== postMatch[1]);
      await route.fulfill({ status: 204 });
      return;
    }

    await fulfillJson(route, 404, {
      error: { code: "NOT_FOUND", message: `Unhandled mock route: ${method} ${url.pathname}` },
    });
  });

  return state;
}

async function fulfillJson(route: Route, status: number, body: unknown) {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}
