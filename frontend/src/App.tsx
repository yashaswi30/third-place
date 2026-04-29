import { BrowserRouter, Routes, Route } from "react-router-dom";
import "@/App.css";
import RootLayout from "@/layouts/RootLayout";
import Events from "@/pages/Events";
import Home from "@/pages/Home";
import Places from "@/pages/Places";
import PlaceDetail from "@/pages/PlaceDetail";

import RegisterInterest from "./pages/RegisterInterest";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<RootLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/places" element={<Places />} />
          <Route path="/events" element={<Events />} />
 </Route>
        <Route path="/register-interest" element={<RegisterInterest />} />
                  <Route path="/places/:placeId" element={<PlaceDetail />} />       

      </Routes>
    </BrowserRouter>
  );
}

export default App;
