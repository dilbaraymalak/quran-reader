import { Route, Switch } from "wouter";
import Reader from "./pages/Reader";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import ForgotPassword from "./pages/ForgotPassword";

// The reader is public: an account only adds cross-device sync, so "/" is never
// guarded. Unknown paths fall through to the reader rather than a dead page.
export default function App() {
  return (
    <Switch>
      <Route path="/" component={Reader} />
      <Route path="/login" component={Login} />
      <Route path="/signup" component={Signup} />
      <Route path="/forgot-password" component={ForgotPassword} />
      <Route>{() => <Reader />}</Route>
    </Switch>
  );
}
