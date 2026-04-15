import { BrowserRouter, Routes, Route } from "react-router-dom";
import "./App.css";
import Home from "./pages/Home";
import Places from "./pages/Places";
import RegisterInterest from "./pages/RegisterInterest";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {}
        <Route path="/" element={<Home />} />
        <Route path="/places" element={<Places />} />
        <Route path="/register-interest" element={<RegisterInterest />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
