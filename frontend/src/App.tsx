import { BrowserRouter, Routes, Route } from "react-router-dom";
import "@/App.css";
import RootLayout from "@/layouts/RootLayout";
import Home from "@/pages/Home";
import Places from "@/pages/Places";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<RootLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/places" element={<Places />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
