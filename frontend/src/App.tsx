import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { useRef } from "react";
import "@/App.css";
import Home from "@/pages/Home";
import Places from "@/pages/Places";

/** Route order — used to determine slide direction. */
const ROUTE_ORDER: Record<string, number> = {
  "/": 0,
  "/places": 1,
};

function AnimatedRoutes() {
  const location = useLocation();
  const prevIndex = useRef(ROUTE_ORDER[location.pathname] ?? 0);
  const currentIndex = ROUTE_ORDER[location.pathname] ?? 0;

  // Direction: positive = navigating right (→), negative = navigating left (←)
  const direction = currentIndex >= prevIndex.current ? 1 : -1;
  prevIndex.current = currentIndex;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, x: direction * 60 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: direction * -60 }}
        transition={{ duration: 0.25, ease: [0.25, 0.1, 0.25, 1] }}
      >
        <Routes location={location}>
          <Route path="/" element={<Home />} />
          <Route path="/places" element={<Places />} />
        </Routes>
      </motion.div>
    </AnimatePresence>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AnimatedRoutes />
    </BrowserRouter>
  );
}

export default App;
