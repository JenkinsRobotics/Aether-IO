import {Home} from './home/Home';
import {shouldShowHome} from '@aether/session/home/runtime';
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@aether/ui/tokens.css";
import "@aether/ui/widgets.css";
import App from "./App";
createRoot(document.getElementById("root")!).render(<StrictMode>{shouldShowHome() ? <Home/> : <App/>}</StrictMode>);
