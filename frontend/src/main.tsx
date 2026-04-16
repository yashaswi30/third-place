import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import "./index.css";
import App from "./App.tsx";
import PasswordGate from "./components/PasswordGate";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 minutes
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <PasswordGate>
      <App />
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            background: "#f5f2ea",
            border: "1px solid #d9d4c7",
            color: "#2d3a35",
          },
        }}
      />
      </PasswordGate>
    </QueryClientProvider>
  </StrictMode>,
);
