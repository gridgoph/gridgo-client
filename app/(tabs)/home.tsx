import { ShopScanIcon } from "@/components/ShopScanIcon";
import { useDesignPreview } from "@/store/designPreview";
import { useThemeColors } from "@/hooks/useTheme";
import { ChevronRight } from "lucide-react-native";
import { usePendingRequests } from "@/hooks/usePendingRequests";
import { RequestRow } from "@/components/orderFlow/RequestRow";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, AppState, Easing, Linking, Pressable, Text, View, useWindowDimensions } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useFocusEffect, useRouter, type Href } from "expo-router";

import { TabScreen } from "@/components/TabScreen";
import { KEYBOARD_CARET_GAP } from "@/components/FormScreen";
import { GridgoLogo, logoRoleForClientAccount } from "@/components/GridgoLogo";
import { HomeCategoryCircles } from "@/components/HomeCategoryCircles";
import { HomeFeaturedPrints } from "@/components/HomeFeaturedPrints";
import { GuideTarget } from "@/components/GuideTarget";
import { HomeExpressTile } from "@/components/HomeExpressTile";
import { HomeRotatingTile } from "@/components/HomeRotatingTile";
import { PromoSheet } from "@/components/PromoSheet";
import { RetiredDraftNotice } from "@/components/RetiredDraftNotice";
import { InviteClaimNotice } from "@/components/InviteClaimNotice";
import { HomeSearch } from "@/components/HomeSearch";
import { HomeActionRow } from "@/components/HomeRow";
import { HomeSmartTile } from "@/components/HomeSmartTile";
import { homeTilesStack } from "@/components/HomeTileSlots";
import { HomeTesterSlot } from "@/components/HomeTesterSlot";
import { MemberConfirmedCard, MemberMatchCard } from "@/components/MemberMatchCard";
import { ScreenHeader } from "@/components/ScreenHeader";
import { usePickerResume } from "@/store/pickerResume";
import { PickerResumeCard, usePickerResumeCard } from "@/components/PickerResumeCard";
import { SeasonBanner } from "@/components/SeasonBanner";
import { TourTarget } from "@/components/TourTarget";
import { LegalNoticeBanner, useLegalNoticeShowing } from "@/components/legal/LegalNoticeBanner";
import { SkeletonBlock } from "@/components/Skeleton";
import { useFontScale } from "@/hooks/useFontScale";
import { usePhotoLinkRefresh } from "@/hooks/usePhotoLinkRefresh";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { makeInert } from "@/lib/inert";
import { useStartPrintJob } from "@/hooks/useStartPrintJob";
import { useTourAutoStart, useTourScreen } from "@/hooks/useTourScreen";
import * as api from "@/lib/api";
import { shouldOpenMissionPopup } from "@/lib/expressGuide";
import { howSoonHref } from "@/lib/howSoon";
import { foundingTesterView } from "@/lib/foundingTester";
import { MY_ORGS_ROUTE } from "@/lib/memberships";
import { PLAY_OPTIN_ROUTE } from "@/lib/playOptin";
import { featuredPrintsFrom, keepHeldFeatured, type HomeSample } from "@/lib/homeSamples";
import { sentOrderCount } from "@/lib/push";
import { useActionableClock } from "@/hooks/useActionableClock";
import { homeJobs, homeNotice, moreNeedingYou } from "@/lib/homeJobs";
import { orderDetailPath } from "@/lib/orderList";
import { useVisibleOrders } from "@/hooks/useVisibleOrders";
import { refreshRecentOrders } from "@/lib/recentOrders";
import { expressChoiceWaiting, orderNextAction } from "@/lib/orderState";
import { smartTileView } from "@/lib/homeSummary";
import { bannersToShow, davaoToday } from "@/lib/seasonWindows";
import { homeCategoryHref } from "@/lib/docsPage";
import { documentsHref, oneOrderOn } from "@/lib/oneOrder";
import { orderFlowOn } from "@/lib/serviceOrder";
import { usePlatformSettings } from "@/store/platformSettings";
import { type ProductCategory } from "@/lib/productCategories";
import { type HomePromotion } from "@/lib/homePromos";
import { useBasketGroupTarget } from "@/store/basketGroup";
import { useCart } from "@/store/cart";
import { useHowSoon } from "@/store/howSoon";
import { pendingNoticeRoom, useHomeLayout } from "@/store/homeLayout";
import { useInviteClaim } from "@/store/inviteClaim";
import { useHomeSummary, useOwnHomeSummary } from "@/store/homeSummary";
import { useMemberships, useOwnMatches } from "@/store/memberships";
import { useNotifications } from "@/store/notifications";
import { useQuickActions } from "@/store/quickActions";
import { trackHomePromo, useOwnHomePromos, useHomePromos } from "@/store/homePromos";
import { useRequestDraft } from "@/store/requestDraft";
import { useSeasonWindows } from "@/store/seasonWindows";
import { useAppUpdate } from "@/store/appUpdate";
import { useExpressGuide } from "@/store/expressGuide";
import { useFoundingTester } from "@/store/foundingTester";
import { useServerNow } from "@/hooks/useVoucherClock";
import { usePushPrompt } from "@/store/pushPrompt";
import { usePriorities } from "@/store/priorities";
import { useSession } from "@/store/session";
import { usePlayOptin } from "@/store/playOptin";
import { useTesterProgram } from "@/store/testerProgram";
import { KEYBOARD_DISMISS_MODE } from "@/lib/keyboardDismiss";

/**
 * Home is one phone screen with no scrolling (client#335): the mark, cart and
 * theme; a search that greets the client; Featured Prints; the five families
 * as illustrated shortcuts; and two tiles — the smart tile and Express
 * (client#441; Reorder lives on Orders and in the "+" sheet).
 *
 * Featured Prints sizes its cards from the screen width. The page gap
 * separates sections and any spare height stays below the tiles. The full
 * job list lives on Orders; Home keeps a single line for a job that is waiting
 * on the client, because "is anything waiting on me" must never need a second
 * tab to answer.
 * The yellow "+" in the tab bar opens every other action.
 */

/** How long surplus notice room takes to ease away once the notice is known. */
const NOTICE_EASE_MS = 250;
/** How young Home's last full read must be for a return to Home to reuse it (`useLiveRefresh`). */
const HOME_FRESH_MS = 10_000;
export default function HomeScreen() {
  const requests = usePendingRequests();
  const servicesOn = usePlatformSettings(s => orderFlowOn(s.settings) || oneOrderOn(s.settings));
  const user = useSession((s) => s.user);
  const router = useRouter();
  const refreshNotifications = useNotifications((s) => s.refresh);
  const refreshAccount = useSession((s) => s.refresh);
  const startJob = useStartPrintJob();
  const preview = useDesignPreview(s => s.enabled);
  const loadCart = useCart((s) => s.load);
  const seasons = useSeasonWindows((s) => s.seasons);
  const dismissedSeasons = useSeasonWindows((s) => s.dismissed);
  const seasonsHydrated = useSeasonWindows((s) => s.hydrated);
  const loadSeasons = useSeasonWindows((s) => s.load);
  const dismissSeason = useSeasonWindows((s) => s.dismiss);
  const summary = useOwnHomeSummary();
  const summaryFailed = useHomeSummary((s) => s.failed);
  const retiredDraft = useRequestDraft((s) => s.retiredNotice);
  const dismissRetiredDraft = useRequestDraft((s) => s.dismissRetiredNotice);
  const inviteNotice = useInviteClaim((s) => s.notice);

  const { orders: snapshot, updating } = useVisibleOrders();
  const [ordersFailed, setOrdersFailed] = useState(false);
  const orders = snapshot ?? (ordersFailed ? [] : null);
  const [categories, setCategories] = useState<ProductCategory[]>(() => api.productCategoriesNow());
  const [samples, setSamples] = useState<HomeSample[] | null>(null);

  // FEATURED PRINTS: GRIDGO's curated list (`GET /featured-prints`). An empty
  // or failed read leaves the block out rather than showing an empty shelf.
  const loadSequence = useRef(0);
  const rereadSamples = useCallback(async () => {
    const read = featuredPrintsFrom(await api.getFeaturedPrints());
    setSamples(read);
    return read;
  }, []);
  const onStalePhoto = usePhotoLinkRefresh(samples?.length ? samples : null, rereadSamples);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    // The account that asked, taken before the read: a late answer must never
    // stamp its count on whoever signed in since (review of UX finding C-25).
    const askedFor = useSession.getState().user?.id ?? null;
    setOrdersFailed(false);
    // A read that failed here leaves Home not fresh: the next focus reads again.
    let failed = false;
    const ordersRead = refreshRecentOrders()
      .then((list) => {
        if (list === null || sequence !== loadSequence.current) return;
        if (askedFor && useSession.getState().user?.id === askedFor) {
          usePushPrompt.getState().noteOrders(askedFor, sentOrderCount(list));
        }
      })
      .catch(() => {
        // Home still starts a print; the waiting line and Reorder wait.
        failed = true;
        if (sequence === loadSequence.current) setOrdersFailed(true);
      });
    const featuredRead = api
      .getFeaturedPrints()
      .then((body) => {
        // The same cards keep the list on screen: a fresh signature on the
        // same photos is not a reason to redraw (`keepHeldFeatured`).
        if (sequence === loadSequence.current) {
          const read = featuredPrintsFrom(body);
          setSamples((held) => keepHeldFeatured(held, read));
        }
      })
      .catch(() => {
        failed = true;
        if (sequence === loadSequence.current) setSamples((current) => current ?? []);
      });
    const categoriesRead = api
      .getProductCategories()
      .then((tree) => {
        // An empty payload must not blank the seed already on screen.
        if (sequence === loadSequence.current && tree.length) setCategories(tree);
      })
      .catch(() => {
        // Seed already on screen.
        failed = true;
      });
    const userId = useSession.getState().user?.id ?? null;
    const reads = [
      ordersRead,
      featuredRead,
      categoriesRead,
      useHomeSummary.getState().load(userId),
      // Partner promos re-read on every focus, so an edit needs no release.
      useHomePromos.getState().load(userId),
      // The Play opt-in read reports this install first: a Play build's report
      // is what enrolls it, so the tester read after it already sees it.
      // A Google Play tester's open counts quietly (nothing for anyone else).
      usePlayOptin
        .getState()
        .load(userId)
        .then(() => useTesterProgram.getState().load(userId)),
      // How to order's flags: the mission popup and the guide (client#441).
      useExpressGuide.getState().load(userId),
      // Shares the inbox read the live stream starts as the app opens.
      refreshNotifications({ joinPending: true }),
      // Coming back from checkout must re-read GRIDGO's basket count.
      loadCart(),
      loadSeasons(),
      // An officer's answer, or a list that names this person.
      useMemberships.getState().load(),
      // The Founding Tester missions ride on the account.
      refreshAccount({ joinPending: true }),
    ];
    const tester = foundingTesterView(useSession.getState().user);
    if (tester?.kind === "missions" && tester.steps.some((step) => step.key === "rated" && step.status === "next")) {
      reads.push(useFoundingTester.getState().loadOpenSurveys());
    }
    // Each panel applies its own answer above; refresh stays busy until every
    // read settles, even if one fails, so invalidations queue one follow-up.
    const settled = await Promise.allSettled(reads);
    return !failed && !useHomeSummary.getState().failed && settled.every((read) => read.status === "fulfilled");
  }, [refreshNotifications, loadCart, loadSeasons, refreshAccount]);

  // Back on Home within seconds of a full read, having sent GRIDGO nothing and
  // with no hint for what Home shows: the same answers are not asked for again.
  useLiveRefresh(["orders", "catalog", "identity", "settings", "credits"], load, {
    focusDelayMs: 0,
    freshForMs: HOME_FRESH_MS,
  });

  useFocusEffect(
    useCallback(() => {
      // Focus loading belongs to useLiveRefresh, alongside invalidations.
      // Back on Home, any "add more from Shop A" errand is over.
      useBasketGroupTarget.getState().clear();
      return () => {
        loadSequence.current++;
      };
    }, []),
  );

  // Coming back to the app on a new day is an open too.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void useTesterProgram.getState().load(useSession.getState().user?.id ?? null);
    });
    return () => subscription.remove();
  }, []);

  const jobs = homeJobs(orders ?? []);
  // Whether a promise is overdue moves with the day, not the second.
  const tileNow = useServerNow(60_000);
  // GRIDGO's time, as the pay screen reads it: an Express payment past its minutes holds nothing.
  // Wakes once more at the first payment deadline, so the notice lets go the moment it closes.
  const homeClock = useActionableClock(orders);
  const notice = homeNotice(jobs, homeClock);
  const waiting = notice?.order ?? null;
  // An order the client must decide on leads the tile with that decision (UX review C-24).
  const tileActionFor = (orderId: string) => {
    if (updating) return null;
    const order = jobs.needsYou.find((row) => row.id === orderId);
    if (!order) return null;
    return orderNextAction(order)?.title ?? (expressChoiceWaiting(order) ? "Choose a shop" : "Open your order");
  };
  const tile = summary || summaryFailed ? smartTileView(summary, user, tileNow, tileActionFor) : null;
  const seasonToday = davaoToday();
  const seasonBanner = seasonsHydrated ? bannersToShow(seasons, dismissedSeasons, seasonToday)[0] ?? null : null;
  // One org at a time, and never over a job that is waiting on the client.
  const memberMatch = useOwnMatches()[0] ?? null;
  const memberConfirmed = useMemberships((s) => s.confirmed);
  const featured = samples ?? [];
  // While the featured read is out, hold its room only if the last read had
  // prints: a GRIDGO with none curated never draws the skeleton (review of C-01).
  const lastFeaturedCount = useHomeLayout((s) => s.featuredCount);
  const showFeatured = samples === null ? lastFeaturedCount !== 0 : featured.length > 0;
  useEffect(() => {
    if (samples) useHomeLayout.getState().noteFeatured(samples.length);
  }, [samples]);
  const legalShowing = useLegalNoticeShowing();
  // Back from a picker Android closed GRIDGO behind (gridgo-client#548).
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const resumeCard = usePickerResumeCard(focused);
  const heldNotice = useHomeLayout((s) => s.notice);

  // One notice, decided before it is drawn (UX review C-01): while the orders
  // read is out, a job waiting on the client may still take the slot, so the
  // slot holds the room it took last time rather than drawing the wrong card
  // and swapping it, and nothing under it moves when the read lands.
  const fallbackNotice = inviteNotice && inviteNotice.userId === user?.id ? (
    <InviteClaimNotice notice={inviteNotice} onDismiss={() => useInviteClaim.getState().dismissNotice()} />
  ) : memberConfirmed ? (
    <MemberConfirmedCard
      membership={memberConfirmed}
      onOpen={() => {
        useMemberships.getState().clearConfirmed();
        router.push(MY_ORGS_ROUTE);
      }}
      onDismiss={() => useMemberships.getState().clearConfirmed()}
    />
  ) : memberMatch ? (
    <MemberMatchCard match={memberMatch} />
  ) : seasonBanner ? (
    <SeasonBanner window={seasonBanner} today={seasonToday} onDismiss={() => dismissSeason(seasonBanner.id)} />
  ) : legalShowing ? (
    <LegalNoticeBanner />
  ) : null;
  const settledNotice = requests.length ? (
    <View className="gg-card-flush">
      <RequestRow request={requests[0]} />
      <MoreNeedYouRow count={requests.length - 1 + (notice ? 1 + notice.more : 0)} />
    </View>
  ) : waiting ? (
    <View className="gg-card-flush">
      <HomeActionRow updating={updating} order={waiting} onPress={() => router.push(orderDetailPath(waiting))} />
      {notice ? <MoreNeedYouRow count={notice.more} /> : null}
    </View>
  ) : (
    fallbackNotice
  );
  const pendingNotice = pendingNoticeRoom(heldNotice, user?.id ?? null, fallbackNotice !== null);
  // Remember the skeleton height for the transition to a smaller notice.
  // Each pending read starts with its own reservation, including zero.
  const [reservedNotice, setReservedNotice] = useState(0);
  const pendingRoom = orders === null && !retiredDraft ? pendingNotice : null;
  if (typeof pendingRoom === "number" && pendingRoom !== reservedNotice) setReservedNotice(pendingRoom);
  // An unseen fallback card holds its own height; measured, it is the room kept.
  const pendingRef = useRef<View>(null);
  const holdingFallback = pendingRoom === "fallback";
  useEffect(() => {
    if (!holdingFallback) return;
    // Unseen and never focusable: its links and buttons are only being measured.
    makeInert(pendingRef.current);
    pendingRef.current?.measure((_x, _y, _width, height) => {
      if (height > 0) setReservedNotice((held) => Math.max(held, Math.round(height)));
    });
  }, [holdingFallback]);
  // Once the notice is known, the room it does not need eases away rather than
  // sitting empty under a smaller card, where it pushed the Express tile under
  // the tab bar. Only the surplus moves: the floor eases from the held room
  // down to the card's own measured height (250 ms, ease-out; at once under
  // reduce motion), then lets go. Easing on down to zero spent the visible
  // part in the curve's first few frames, which still read as a jump. React
  // Native's own Animated, not Reanimated: on web Reanimated's first timing
  // frame can land before its start time and overshoot the held room.
  const reducedMotion = useReducedMotion();
  const [noticeFloor] = useState(() => new Animated.Value(0));
  const floorReleased = useRef(false);
  const [settledHeight, setSettledHeight] = useState<number | null>(null);
  const noticeSettled = orders !== null || Boolean(retiredDraft);
  const noticeSettledEmpty = orders !== null && !retiredDraft && !settledNotice;
  const noticeShown = orders !== null && !retiredDraft && settledNotice !== null;
  useEffect(() => {
    if (!noticeSettled) {
      // A new read holds only the room its skeleton actually takes.
      floorReleased.current = false;
      noticeFloor.setValue(reservedNotice);
      return;
    }
    // Only ease to a visible card. An empty slot leaves the layout immediately,
    // and a notice that arrives later has no skeleton to transition from.
    const target = noticeShown ? settledHeight : 0;
    if (floorReleased.current || target === null) return;
    if (!noticeShown || reducedMotion || reservedNotice <= target) {
      floorReleased.current = true;
      noticeFloor.setValue(0);
      return;
    }
    const ease = Animated.timing(noticeFloor, {
      toValue: target,
      duration: NOTICE_EASE_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    });
    // Started on the next frame, so the render that brought the notice in
    // does not eat the first part of the ease.
    const frame = requestAnimationFrame(() =>
      ease.start(({ finished }) => {
        if (!finished) return;
        noticeFloor.setValue(0);
        floorReleased.current = true;
      }),
    );
    return () => {
      cancelAnimationFrame(frame);
      ease.stop();
    };
  }, [noticeSettled, reservedNotice, reducedMotion, noticeFloor, noticeShown, settledHeight]);
  useEffect(() => {
    if (noticeSettledEmpty && user?.id) useHomeLayout.getState().noteNotice(user.id, 0);
  }, [noticeSettledEmpty, user?.id]);
  // Measured once it settles as well: react-native-web's layout events do not
  // always reach a view inside this scroll view.
  const noticeRef = useRef<View>(null);
  const waitingId = requests[0]?.id ?? waiting?.id ?? null;
  const userIdForNotice = user?.id;
  const noteSettledHeight = (height: number) => {
    if (height <= 0) return;
    setSettledHeight(Math.round(height));
    if (userIdForNotice) useHomeLayout.getState().noteNotice(userIdForNotice, height);
  };
  useEffect(() => {
    if (!noticeShown) return;
    noticeRef.current?.measure((_x, _y, _width, height) => noteSettledHeight(height));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- measured when the notice changes, not per render
  }, [noticeShown, waitingId, userIdForNotice]);

  // The first-order tour starts here, once, for a client with nothing on press.
  useTourScreen("home");
  // How to order is the first-time walk now; the first-order tour starts by
  // itself only on a GRIDGO without it (Account still replays it).
  const guideUnavailable = useExpressGuide((s) => s.unavailable);
  // Give the client a chance to use the guide they just finished. The
  // optional mission and tours remain available from Account.
  const firstRankingSaved = usePriorities((s) => s.firstRankingSaved);
  useTourAutoStart(!firstRankingSaved && !updating && orders !== null && orders.length === 0 && guideUnavailable);

  // The mission popup (client#441): once a launch, at most once a Manila day
  // (GRIDGO's `showPopup`), only while Home is up and nothing else is asking.
  const guide = useExpressGuide((s) => s.guide);
  const popupOpened = useExpressGuide((s) => s.popupOpened);
  const guideOn = useExpressGuide((s) => s.progress !== null);
  const pushPromptOpen = usePushPrompt((s) => s.open);
  const updatePrompt = useAppUpdate((s) => s.promptOpen || s.completed !== null);
  const recoveringPick = usePickerResume((s) => s.recovered !== null);
  const popupDue =
    focused &&
    !firstRankingSaved &&
    !recoveringPick &&
    !pushPromptOpen &&
    !updatePrompt &&
    shouldOpenMissionPopup({ guide, view: foundingTesterView(user), openedThisLaunch: popupOpened, guideRunning: guideOn });
  useEffect(() => {
    if (!popupDue) return;
    useExpressGuide.getState().popupShown();
    router.push("/mission");
  }, [popupDue, router]);

  // The promo slot (client#402): Home only, never checkout, payment or tracking.
  const promos = useOwnHomePromos();
  const [openPromo, setOpenPromo] = useState<HomePromotion | null>(null);
  // Either sheet covers the tile: no turning and no views under it.
  const quickActionsOpen = useQuickActions((s) => s.open);
  const showPromo = useCallback((promo: HomePromotion) => trackHomePromo(promo.id, "view"), []);
  const openPromoLink = useCallback((promo: HomePromotion) => {
    trackHomePromo(promo.id, "tap");
    void Linking.openURL(promo.linkUrl).catch(() => undefined);
  }, []);
  const pressPromo = (promo: HomePromotion) => {
    if (promo.tapAction === "link") {
      openPromoLink(promo);
      return;
    }
    trackHomePromo(promo.id, "open");
    setOpenPromo(promo);
  };

  const [searchOpen, setSearchOpen] = useState(false);
  const [smartTileHeight, setSmartTileHeight] = useState(0);
  const [reorderTileHeight, setReorderTileHeight] = useState(0);
  const [promoTileHeight, setPromoTileHeight] = useState(0);
  const { width: windowWidth } = useWindowDimensions();
  const fontScale = useFontScale();
  const stackBottomTiles = homeTilesStack(windowWidth, fontScale, promos);
  const bottomRowMinHeight = Math.max(smartTileHeight, reorderTileHeight, promos.length ? promoTileHeight : 0);
  const rotatingMinHeight = stackBottomTiles
    ? Math.max(reorderTileHeight, promos.length ? promoTileHeight : 0)
    : bottomRowMinHeight;
  const firstName = (user?.name ?? "").trim().split(/\s+/)[0];

  return (
    <TabScreen>
      {/*
        Keyboard-aware because Home takes typing: the search's results must
        not open behind the keyboard. The content is sized to the screen, so
        nothing scrolls unless the phone is too small to hold it.
      */}
      <KeyboardAwareScrollView
        overScrollMode="never"
        className="gg-screen"
        contentContainerStyle={{ flexGrow: 1 }}
        bottomOffset={KEYBOARD_CARET_GAP}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={KEYBOARD_DISMISS_MODE}
      >
        <View className="gg-page grow gap-3 pb-4 pt-2">
          <ScreenHeader>
            <GridgoLogo preview={preview} role={logoRoleForClientAccount(user?.accountType)} />
          </ScreenHeader>

          <TourTarget step="home.search">
            <View className="flex-row items-start gap-2">
              <View className="min-w-0 flex-1">
                <HomeSearch
                  categories={categories}
                  placeholder={!preview && firstName ? `Hello ${firstName}, what are we printing?` : "What are we printing?"}
                  onPick={(category, subcategory) => startJob(category.code, subcategory.code)}
                  onOpenPicker={(query) =>
                    router.push(query ? { pathname: "/request/category", params: { q: query } } : "/request/category")
                  }
                  onResultsChange={setSearchOpen}
                />
              </View>
              {preview && !searchOpen && (
                <Pressable accessibilityRole="button" accessibilityLabel="Scan a shop’s QR" className="h-12 w-12 items-center justify-center rounded-field bg-surface"
                  onPress={() => router.push("/scan")}>
                  <ShopScanIcon />
                </Pressable>
              )}
            </View>
          </TourTarget>

          {searchOpen ? null : (
            <>
              {/* An Express payment Android closed GRIDGO on (gridgo-client#548): it has
                  minutes left, so it waits on neither the orders read nor any other notice. */}
              {resumeCard ? (
                <View className="gap-2">
                  <PickerResumeCard view={resumeCard} />
                  {orders ? (
                    <View className="gg-card-flush">
                      <MoreNeedYouRow count={moreNeedingYou(jobs, homeClock, resumeCard.orderId)} first />
                    </View>
                  ) : null}
                </View>
              ) : retiredDraft ? (
                <RetiredDraftNotice onDismiss={dismissRetiredDraft} />
              ) : orders === null ? (
                pendingNotice === "fallback" ? (
                  <View
                    ref={pendingRef}
                    testID="home-notice-pending"
                    pointerEvents="none"
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    onLayout={(event) => {
                      const height = Math.round(event.nativeEvent.layout.height);
                      if (height > 0) setReservedNotice((held) => Math.max(held, height));
                    }}
                  >
                    <View style={{ opacity: 0 }}>{fallbackNotice}</View>
                    <View className="absolute inset-0">
                      <SkeletonBlock className="h-full w-full rounded-card" />
                    </View>
                  </View>
                ) : pendingNotice > 0 ? (
                  <View
                    testID="home-notice-pending"
                    style={{ height: pendingNotice }}
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                  >
                    <SkeletonBlock className="h-full w-full rounded-card" />
                  </View>
                ) : null
              ) : settledNotice ? (
                <Animated.View testID="home-notice-room" style={{ minHeight: noticeFloor }}>
                  <View
                    ref={noticeRef}
                    testID="home-notice"
                    onLayout={(event) => noteSettledHeight(event.nativeEvent.layout.height)}
                  >
                    {settledNotice}
                  </View>
                </Animated.View>
              ) : null}

              <HomeTesterSlot onOpenPlayOptin={() => router.push(PLAY_OPTIN_ROUTE)} />

              {/*
                Without curated prints, the categories and
                tiles move up under the notice rather than leaving an empty band
                between them (UX review C-01). The spare room goes to the foot.
              */}
              {showFeatured ? (
                <HomeFeaturedPrints
                  samples={featured}
                  loading={samples === null}
                  onPick={(sample) => startJob(sample.categoryCode, sample.subcategoryCode)}
                  onSeeAll={() => router.push("/request/category")}
                  onStalePhoto={onStalePhoto}
                />
              ) : null}

              {categories.length ? (
                <TourTarget step="home.categories">
                  {/* Named like Featured prints above it, so Home reads as two sections. */}
                  <View className="gap-2">
                    <Text className="text-h3 text-text-primary" accessibilityRole="header">
                      Shop by category
                    </Text>
                    <HomeCategoryCircles
                      categories={categories}
                      onPress={(category) => router.push(homeCategoryHref(category.code, servicesOn))}
                      expressBadge
                    />
                  </View>
                </TourTarget>
              ) : null}

              <View
                testID="home-bottom-tiles"
                className={stackBottomTiles ? "flex-col gap-3" : "flex-row items-stretch gap-3"}
              >
                {/* A bare column: flex-basis counts a tile's own padding and border, and only the left tile carries them. */}
                <View
                  className={stackBottomTiles ? "w-full" : "flex-1"}
                  style={stackBottomTiles ? { minWidth: 0 } : { minWidth: 0, flexBasis: 0 }}
                >
                  <HomeSmartTile
                    view={tile}
                    onPress={(href) => router.push(href as Href)}
                    minHeight={stackBottomTiles ? undefined : bottomRowMinHeight}
                    onIntrinsicHeight={setSmartTileHeight}
                  />
                </View>
                <HomeRotatingTile
                  stacked={stackBottomTiles}
                  reorder={
                    <GuideTarget step="home.express" className="grow">
                      <HomeExpressTile
                        stacked={stackBottomTiles}
                        minHeight={rotatingMinHeight}
                        onIntrinsicHeight={setReorderTileHeight}
                        onPress={() => {
                          if (oneOrderOn(usePlatformSettings.getState().settings)) return router.push(documentsHref());
                          useHowSoon.getState().open();
                          router.push(howSoonHref());
                        }}
                      />
                    </GuideTarget>
                  }
                  promos={promos}
                  onPromoPress={pressPromo}
                  onPromoShown={showPromo}
                  paused={openPromo !== null || quickActionsOpen}
                  minHeight={rotatingMinHeight}
                  onIntrinsicHeight={setPromoTileHeight}
                />
              </View>
            </>
          )}
        </View>
      </KeyboardAwareScrollView>

      <PromoSheet
        promo={openPromo}
        onClose={() => setOpenPromo(null)}
        onOpenLink={(promo) => {
          setOpenPromo(null);
          openPromoLink(promo);
        }}
      />
    </TabScreen>
  );
}


/**
 * "N more jobs need you" under the notice. It opens Orders on the filter that
 * shows those jobs, whatever filter the tab was left on (review of #555).
 */
function MoreNeedYouRow({ count, first = false }: { count: number; first?: boolean }) {
  const router = useRouter();
  const colors = useThemeColors();
  if (count <= 0) return null;
  return (
    <Pressable
      onPress={() => router.navigate({ pathname: "/(tabs)/orders", params: { filter: "needs_you", at: String(Date.now()) } })}
      accessibilityRole="button"
      className={first ? "gg-touch flex-row items-center px-4" : "gg-touch flex-row items-center border-t border-outline px-4"}
    >
      <Text className="flex-1 text-body font-medium text-text-secondary">
        {count} more {count === 1 ? "job needs" : "jobs need"} you
      </Text>
      <ChevronRight size={18} color={colors.textMuted} />
    </Pressable>
  );
}
