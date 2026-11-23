import { lazy, Suspense } from "react";
import { Route, Switch } from "wouter";
const Reader = lazy(() => import("./pages/Reader"));
const ReaderRoute = () => <Suspense fallback={<div className="reader-sabaq-skeleton" role="status" aria-label="Loading reader" />}><Reader /></Suspense>;
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import ForgotPassword from "./pages/ForgotPassword";

// The reader is public: an account only adds cross-device sync, so "/" is never
// guarded. Unknown paths fall through to the reader rather than a dead page.
export default function App() {
  return (
    <Switch>
      <Route path="/" component={ReaderRoute} />
      <Route path="/login" component={Login} />
      <Route path="/signup" component={Signup} />
      <Route path="/forgot-password" component={ForgotPassword} />
      <Route>{() => <ReaderRoute />}</Route>
    </Switch>
  );
}
