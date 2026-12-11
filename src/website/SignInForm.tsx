import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { style, useStyles } from "purse-styles";
import "./SignInForm.css";

export type SignInState = "default" | "loading" | "error";

type Screen = SignInState | "choose" | "checking" | "link" | "done" | "new";
type Direction = "forward" | "back";

type Account = {
  name: string;
  email: string;
  color: string;
};

const ACCOUNTS: Account[] = [
  { name: "Ada Lovelace", email: "ada@notely.app", color: "#0f766e" },
  { name: "Ada Lovelace", email: "ada@gmail.com", color: "#1a73e8" },
];

const ORDER: Record<Screen, number> = {
  default: 0,
  loading: 0,
  error: 0,
  choose: 1,
  checking: 2,
  link: 3,
  done: 4,
  new: 4,
};

const EXIT_MS = 240;

/**
 * Keeps the previous screen and card height inside the live preview iframe so
 * jumping back or across branches in the flow animates smoothly, not only
 * direct parent-to-child play steps.
 */
let lastLive: { screen: Screen; account: Account; height: number } | undefined;

/**
 * Notely's sign-in page, the example app the homepage's documents preview. It
 * keeps its own light look, unlike productdoc's, so it reads as the reader's
 * app. Google sign-in stays inside one component so state transitions animate.
 */
export function SignInForm(props: { state: SignInState }) {
  const mountedAt = useRef(Date.now());
  const handoff = useRef(lastLive);
  const [screen, setScreen] = useState<Screen>(props.state);
  const [account, setAccount] = useState<Account>(ACCOUNTS[0]!);
  const [dir, setDir] = useState<Direction>(() => {
    const prev = handoff.current;
    if (prev === undefined) return "forward";
    return ORDER[props.state] < ORDER[prev.screen] ? "back" : "forward";
  });
  const [entering, setEntering] = useState(() => {
    const prev = handoff.current;
    return prev !== undefined && prev.screen !== props.state;
  });
  const [leaving, setLeaving] = useState<
    { screen: Screen; account: Account; dir: Direction } | undefined
  >(() => {
    const prev = handoff.current;
    if (prev === undefined || prev.screen === props.state) return undefined;
    const nextDir: Direction =
      ORDER[props.state] < ORDER[prev.screen] ? "back" : "forward";
    return { screen: prev.screen, account: prev.account, dir: nextDir };
  });
  const [height, setHeight] = useState<number | undefined>(
    () => handoff.current?.height,
  );
  const [ready, setReady] = useState(() => handoff.current !== undefined);
  const stageRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef(screen);
  const accountRef = useRef(account);
  screenRef.current = screen;
  accountRef.current = account;

  const transitionTo = (
    next: Screen,
    nextAccount?: Account,
    explicitDir?: Direction,
  ) => {
    const current = screenRef.current;
    const currentAccount = accountRef.current;
    const nextDir: Direction =
      explicitDir ?? (ORDER[next] < ORDER[current] ? "back" : "forward");
    if (nextAccount) setAccount(nextAccount);
    setDir(nextDir);
    setEntering(true);
    // If PreviewRoute just mounted and replayed a step immediately, keep the
    // previous live screen as the outgoing layer instead of flashing "default".
    const justMounted = Date.now() - mountedAt.current < 80;
    if (!justMounted || handoff.current === undefined) {
      setLeaving({ screen: current, account: currentAccount, dir: nextDir });
    }
    setScreen(next);
  };

  useEffect(() => {
    if (leaving === undefined) return;
    const timer = window.setTimeout(() => setLeaving(undefined), EXIT_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  useEffect(() => {
    if (screen !== "checking") return;
    const timer = window.setTimeout(
      () => transitionTo(account.email === "ada@notely.app" ? "link" : "new"),
      500,
    );
    return () => clearTimeout(timer);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- transitionTo reads refs.
  }, [screen, account]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (stage === null) return;
    const measure = () => {
      const next = Math.ceil(stage.getBoundingClientRect().height);
      if (next <= 0) return;
      setHeight(next);
      if (document.documentElement.dataset.previewMode !== "thumbnail") {
        lastLive = {
          screen: screenRef.current,
          account: accountRef.current,
          height: next,
        };
      }
    };
    if (handoff.current !== undefined) {
      // Let the browser paint one frame at the old height, then morph smoothly.
      const raf = requestAnimationFrame(measure);
      const observer = new ResizeObserver(measure);
      observer.observe(stage);
      return () => {
        cancelAnimationFrame(raf);
        observer.disconnect();
      };
    }
    measure();
    const raf = requestAnimationFrame(() => setReady(true));
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (
      height !== undefined &&
      document.documentElement.dataset.previewMode !== "thumbnail"
    ) {
      lastLive = { screen, account, height };
    }
  }, [screen, account, height]);

  const surface = screen === "choose" ? "google" : "notely";

  return (
    <div
      className="notely-shell"
      data-surface={surface}
      data-ready={ready || undefined}
      style={height !== undefined ? { height } : undefined}
    >
      <div ref={stageRef} className="notely-stage">
        {leaving !== undefined && (
          <div
            className="notely-panel"
            data-surface={leaving.screen === "choose" ? "google" : "notely"}
            data-leaving=""
            data-dir={leaving.dir}
            aria-hidden="true"
            inert
          >
            <ScreenView
              screen={leaving.screen}
              account={leaving.account}
              onChoose={() => {}}
              onPick={() => {}}
              onLink={() => {}}
              onBack={() => {}}
            />
          </div>
        )}
        <div
          key={screen}
          className="notely-panel"
          data-surface={surface}
          data-entering={entering || undefined}
          data-dir={dir}
        >
          <ScreenView
            screen={screen}
            account={account}
            onChoose={() => transitionTo("choose", undefined, "forward")}
            onPick={(picked) => transitionTo("checking", picked, "forward")}
            onLink={() => transitionTo("done", undefined, "forward")}
            onBack={(target) => transitionTo(target, undefined, "back")}
          />
        </div>
      </div>
    </div>
  );
}

function ScreenView(props: {
  screen: Screen;
  account: Account;
  onChoose: () => void;
  onPick: (account: Account) => void;
  onLink: () => void;
  onBack: (target: "default" | "choose") => void;
}) {
  const card = useStyles(styles.card);
  const centeredCard = useStyles(styles.card, styles.centered);
  const title = useStyles(styles.title);
  const sub = useStyles(styles.sub);
  const googleBtn = useStyles(styles.google);
  const or = useStyles(styles.or);
  const field = useStyles(styles.field);
  const submit = useStyles(styles.submit);
  const error = useStyles(styles.error);
  const accountPill = useStyles(styles.accountPill);
  const googleHeader = useStyles(styles.googleHeader);
  const googleBody = useStyles(styles.googleBody);
  const googleTitle = useStyles(styles.googleTitle);
  const googleSub = useStyles(styles.googleSub);
  const googleApp = useStyles(styles.googleApp);
  const googleList = useStyles(styles.googleList);
  const googleRow = useStyles(styles.googleRow);
  const googleName = useStyles(styles.googleName);
  const googleEmail = useStyles(styles.googleEmail);
  const googleOther = useStyles(styles.googleOther);
  const avatar = useStyles(styles.avatar);
  const ghostIcon = useStyles(styles.ghostIcon);

  if (props.screen === "choose") {
    return (
      <div>
        <div className={googleHeader}>
          <GoogleMark size={16} />
          <span>Sign in with Google</span>
        </div>
        <div className={googleBody}>
          <p className={googleTitle}>Choose an account</p>
          <p className={googleSub}>
            to continue to <span className={googleApp}>Notely</span>
          </p>
          <div className={googleList}>
            {ACCOUNTS.map((item) => (
              <button
                key={item.email}
                type="button"
                aria-label={item.email}
                className={`${googleRow} notely-google-row`}
                onClick={() => props.onPick(item)}
              >
                <span
                  className={avatar}
                  style={{ background: item.color }}
                  aria-hidden
                >
                  {item.name[0]}
                </span>
                <span>
                  <span className={googleName}>{item.name}</span>
                  <span className={googleEmail}>{item.email}</span>
                </span>
              </button>
            ))}
            <button
              type="button"
              className={`${googleRow} ${googleOther} notely-google-row`}
              onClick={() => props.onBack("default")}
            >
              <span className={ghostIcon} aria-hidden>
                <PersonIcon />
              </span>
              <span className={googleName}>Use another account</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (props.screen === "checking") {
    return (
      <div className={centeredCard}>
        <span className="notely-spinner" aria-hidden />
        <p className={title}>Signing you in…</p>
        <p className={sub}>Checking {props.account.email}</p>
      </div>
    );
  }

  if (props.screen === "link") {
    return (
      <div className={card}>
        <p className={title}>You already have an account</p>
        <p className={sub}>
          {props.account.email} uses a password. Link Google to sign in either
          way.
        </p>
        <div className={accountPill}>
          <span
            className={avatar}
            style={{ background: props.account.color }}
            aria-hidden
          >
            {props.account.name[0]}
          </span>
          <span>
            <span className={googleName}>{props.account.name}</span>
            <span className={googleEmail}>{props.account.email}</span>
          </span>
        </div>
        <button type="button" className={submit} onClick={props.onLink}>
          Link Google to this account
        </button>
        <button
          type="button"
          className={googleBtn}
          onClick={() => props.onBack("choose")}
        >
          Use a different account
        </button>
      </div>
    );
  }

  if (props.screen === "done" || props.screen === "new") {
    return (
      <div className={centeredCard}>
        <span className="notely-check-badge" aria-hidden>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
            <path
              d="M5 13l4.5 4.5L19 7.5"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <p className={title}>
          {props.screen === "done"
            ? "Welcome back, Ada"
            : "Welcome to Notely, Ada"}
        </p>
        <p className={sub}>
          {props.screen === "done"
            ? "Google is now linked to your account."
            : "Your new account is ready."}
        </p>
        <button
          type="button"
          className={googleBtn}
          onClick={() => props.onBack("default")}
        >
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div className={card}>
      <p className={title}>Sign in to Notely</p>
      <button
        type="button"
        className={googleBtn}
        disabled={props.screen === "loading"}
        onClick={props.onChoose}
      >
        <GoogleMark size={16} />
        {props.screen === "loading"
          ? "Connecting to Google…"
          : "Continue with Google"}
      </button>
      {props.screen === "error" && (
        <p className={error}>Google sign-in was cancelled. Try again.</p>
      )}
      <p className={or}>or</p>
      <input className={field} aria-label="Email" placeholder="Email" />
      <input
        className={field}
        aria-label="Password"
        placeholder="Password"
        type="password"
      />
      <button type="button" className={submit}>
        Sign in
      </button>
    </div>
  );
}

function GoogleMark(props: { size: number }) {
  return (
    <svg width={props.size} height={props.size} viewBox="0 0 48 48" aria-hidden>
      <path
        fill="#EA4335"
        d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.2l7.9 6.2C12.5 13.6 17.8 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"
      />
      <path
        fill="#FBBC05"
        d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C1 16.6 0 20.2 0 24s1 7.4 2.7 10.8l7.9-6.2z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.2C6.6 42.6 14.6 48 24 48z"
      />
    </svg>
  );
}

function PersonIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M5.5 19.5a6.5 6.5 0 0 1 13 0"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

const font = 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif';
const googleFont = '"Roboto", system-ui, -apple-system, "Segoe UI", sans-serif';
const control = {
  boxSizing: "border-box",
  width: "100%",
  height: 38,
  borderRadius: 11,
  font: `500 13.5px ${font}`,
  transition: "transform 100ms ease, border-color 140ms ease",
  "&:active": { transform: "scale(0.985)" },
} as const;

const styles = {
  card: style({
    display: "flex",
    flexDirection: "column",
    gap: 9,
    width: "100%",
    color: "#2b2320",
    fontFamily: font,
  }),
  centered: style({
    alignItems: "center",
    textAlign: "center",
    paddingBlock: 8,
  }),
  title: style({
    margin: "0 0 2px",
    font: `700 16.5px/1.25 ${font}`,
  }),
  sub: style({
    margin: "0 0 4px",
    font: `500 12.5px/1.45 ${font}`,
    color: "#7c6e63",
  }),
  google: style(control, {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    border: "1px solid #e2d6c6",
    background: "#fff",
    color: "#2b2320",
    cursor: "pointer",
    "&:hover": { background: "#fbf7f1" },
    "&:disabled": { cursor: "progress", color: "#8a7b70" },
  }),
  or: style({
    margin: 0,
    textAlign: "center",
    font: `500 12px ${font}`,
    color: "#8a7b70",
  }),
  field: style(control, {
    padding: "0 13px",
    border: "1px solid #e2d6c6",
    background: "#fff",
    color: "#2b2320",
    outline: "none",
    "&:focus": { borderColor: "#d9603b" },
    "&::placeholder": { color: "#a89a8f" },
  }),
  submit: style(control, {
    border: 0,
    borderRadius: 999,
    background: "#d9603b",
    boxShadow: "0 2px 0 #b84a2a",
    color: "#fff",
    fontWeight: 700,
    cursor: "pointer",
    "&:hover": { background: "#cf5632" },
  }),
  error: style({ margin: 0, font: `500 12px ${font}`, color: "#b3261e" }),
  accountPill: style({
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "9px 11px",
    marginBlock: "2px 4px",
    borderRadius: 11,
    border: "1px solid #ece1d2",
    background: "#fbf7f0",
    textAlign: "left",
  }),
  googleHeader: style({
    display: "flex",
    alignItems: "center",
    gap: 9,
    padding: "11px 18px",
    borderBottom: "1px solid #e8eaed",
    font: `500 13px/1 ${googleFont}`,
    color: "#5f6368",
  }),
  googleBody: style({
    padding: "16px 18px 10px",
    fontFamily: googleFont,
  }),
  googleTitle: style({
    margin: 0,
    font: `400 19px/1.25 ${googleFont}`,
    color: "#202124",
    letterSpacing: "-0.01em",
  }),
  googleSub: style({
    margin: "4px 0 12px",
    font: `400 13px/1.4 ${googleFont}`,
    color: "#5f6368",
  }),
  googleApp: style({
    color: "#1a73e8",
    fontWeight: 500,
  }),
  googleList: style({
    display: "flex",
    flexDirection: "column",
    marginInline: -18,
  }),
  googleRow: style({
    display: "flex",
    alignItems: "center",
    gap: 12,
    width: "100%",
    padding: "10px 18px",
    border: 0,
    borderTop: "1px solid #e8eaed",
    background: "transparent",
    textAlign: "left",
    fontFamily: googleFont,
    cursor: "pointer",
    "&:hover": { background: "#f8f9fa" },
    "&:active": { background: "#f1f3f4" },
  }),
  googleOther: style({
    paddingBlock: 11,
    color: "#3c4043",
  }),
  googleName: style({
    display: "block",
    font: `500 13px/1.3 ${googleFont}`,
    color: "#202124",
  }),
  googleEmail: style({
    display: "block",
    font: `400 12px/1.3 ${googleFont}`,
    color: "#5f6368",
  }),
  avatar: style({
    display: "grid",
    placeItems: "center",
    flex: "none",
    width: 32,
    height: 32,
    borderRadius: "50%",
    color: "#fff",
    font: `500 14px/1 ${googleFont}`,
  }),
  ghostIcon: style({
    display: "grid",
    placeItems: "center",
    flex: "none",
    width: 32,
    height: 32,
    borderRadius: "50%",
    color: "#5f6368",
  }),
};
