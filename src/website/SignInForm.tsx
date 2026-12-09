import { useEffect, useState } from "react";
import { style, useStyles } from "purse-styles";

export type SignInState = "default" | "loading" | "error";

/**
 * Notely's sign-in page, the example app the homepage's documents preview. It
 * keeps its own light look, unlike productdoc's, so it reads as the reader's
 * app. Continue with Google really runs: it connects, then signs Ada in.
 */
export function SignInForm(props: { state: SignInState }) {
  const [state, setState] = useState<SignInState | "done">(props.state);
  useEffect(() => {
    if (state !== "loading" || props.state === "loading") return;
    const timer = setTimeout(() => setState("done"), 1400);
    return () => clearTimeout(timer);
  }, [state, props.state]);
  const card = useStyles(styles.card);
  const title = useStyles(styles.title);
  const google = useStyles(styles.google);
  const or = useStyles(styles.or);
  const field = useStyles(styles.field);
  const submit = useStyles(styles.submit);
  const error = useStyles(styles.error);
  if (state === "done")
    return (
      <div className={card}>
        <p className={title}>Welcome back, Ada</p>
        <p className={or}>Signed in as ada@notely.app with Google</p>
        <button
          type="button"
          className={google}
          onClick={() => setState("default")}
        >
          Sign out
        </button>
      </div>
    );
  return (
    <div className={card}>
      <p className={title}>Sign in to Notely</p>
      <button
        type="button"
        className={google}
        disabled={state === "loading"}
        onClick={() => setState("loading")}
      >
        <GoogleMark />
        {state === "loading" ? "Connecting to Google…" : "Continue with Google"}
      </button>
      {state === "error" && (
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

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden>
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

const font = 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif';
const control = {
  boxSizing: "border-box",
  width: "100%",
  height: 40,
  borderRadius: 12,
  font: `500 14px ${font}`,
} as const;

const styles = {
  card: style({
    display: "flex",
    flexDirection: "column",
    gap: 10,
    width: "min(260px, 100%)",
    color: "#2b2320",
    fontFamily: font,
  }),
  title: style({ margin: "0 0 4px", font: `700 17px ${font}` }),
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
    padding: "0 14px",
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
  }),
  error: style({ margin: 0, font: `500 12px ${font}`, color: "#b3261e" }),
};
