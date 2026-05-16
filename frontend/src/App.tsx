import { BrowserRouter, Routes, Route } from "react-router-dom";
import "@/App.css";
import RootLayout from "@/layouts/RootLayout";
import Events from "@/pages/Events";
import Home from "@/pages/Home";
import Places from "@/pages/Places";
import PlaceDetail from "@/pages/PlaceDetail";
import AiPlanner from "@/pages/AiPlanner";
import RegisterInterest from "./pages/RegisterInterest";
import RecommendationsPage from "./pages/RecommendationsPage";
import ItineraryPage from "./pages/ItineraryPage";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<RootLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/places" element={<Places />} />
          <Route path="/events" element={<Events />} />
          <Route path="/ai-planner" element={<AiPlanner />} />
          <Route path="/recommendations" element={<RecommendationsPage />} />
          <Route path="/itinerary" element={<ItineraryPage />} />
 </Route>
        <Route path="/register-interest" element={<RegisterInterest />} />
                  <Route path="/places/:placeId" element={<PlaceDetail />} />       

      </Routes>
    </BrowserRouter>
  );
}

export default App;
