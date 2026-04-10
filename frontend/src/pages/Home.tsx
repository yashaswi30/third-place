import Footer from "../components/Footer";
import Navbar from "../components/Navbar";
import PlaceCarousel from "../components/PlaceCarousel";
import community from "../assets/community.jpg";

const Home = () => {
  return (
    <div className="bg-[#f5f2ea]">
<Navbar></Navbar>
      {/* HERO */}
      <div className="h-[70vh] flex flex-col items-center justify-center text-center bg-[url('/bg.jpg')] bg-cover bg-center relative">
        <div className="absolute inset-0 bg-white/70" />

        <div className="relative z-10">
          <h1 className="text-5xl font-bold text-gray-900">
            Where would you like to <br />
            <span className="text-green-700">connect today?</span>
          </h1>

          {/* Search */}
          <div className="mt-6 flex items-center bg-white rounded-full shadow-md px-4 py-2 w-[500px] mx-auto">
            <input
              className="flex-1 outline-none px-2"
              placeholder="Enter your suburb name..."
            />
            <button className="bg-green-700 text-white px-4 py-2 rounded-full">
              Search →
            </button>
          </div>

          {/* Filters */}
          <div className="mt-4 flex gap-3 justify-center">
  
  <span className="bg-green-100 text-green-800 px-4 py-1 rounded-full text-sm">
    Quiet Zone
  </span>

  <span className="bg-orange-100 text-orange-800 px-4 py-1 rounded-full text-sm">
    Pet Friendly
  </span>

  <span className="bg-blue-100 text-blue-800 px-4 py-1 rounded-full text-sm">
    Fast Wi-Fi
  </span>

  <span className="bg-emerald-100 text-emerald-800 px-4 py-1 rounded-full text-sm">
    Outdoor Seating
  </span>

</div>
        </div>
      </div>

      {/* CARDS */}
       <div className="bg-[#f5f2ea]">
      {/* your hero */}
      <PlaceCarousel />
      {/* rest of your sections */}
    </div>


      {/* WHAT IS THIRD PLACE */}
      
      <div className="px-10 mt-16 grid grid-cols-2 gap-10 p-10">
        <div>
          <h2 className="text-3xl font-bold text-green-800">
            What is a Third Place?
          </h2>
          <p className="mt-4 text-gray-700">
            In sociology, the <span className="text-orange-500">Third Place </span> is the social surroundings
separate from the two usual social environments of home
("first place") and the workplace ("second place").
          </p>
        </div>
<div>
    <div className="flex gap-6 mb-6 justify-center">
    
    {/* 1st Place */}
    <div className="bg-white rounded-xl px-6 py-5 w-[220px] text-center">
      <p className="text-xs text-gray-500 tracking-wide">1ST PLACE</p>
      <h3 className="text-lg font-semibold text-green-800 mt-1">Home</h3>
    </div>

    {/* 2nd Place */}
    <div className="bg-white rounded-xl px-6 py-5 w-[220px] text-center">
      <p className="text-xs text-gray-500 tracking-wide">2ND PLACE</p>
      <h3 className="text-lg font-semibold text-green-800 mt-1">Work</h3>
    </div>

  </div>
        <div className="bg-green-800 text-white p-8 rounded-xl text-center">
          <p className="text-sm">THE CATALYST</p>
          <h3 className="text-xl font-bold mt-2">The Third Place</h3>
          <p className="text-sm mt-1">Where community actually happens.</p>
        </div>
      </div>
</div>
      {/* MISSION */}
      <div className="px-10 mt-20 grid grid-cols-2 gap-10">
        <div>
          <h2 className="text-4xl font-bold">
            Creating the <span className="text-green-700">Hearth</span> of the Modern Neighborhood.
          </h2>

          <div className="mt-6 space-y-6">
            <div>
              <h4 className="font-semibold">Social Connection</h4>
              <p className="text-gray-600 text-sm">
                Break the isolation of digital screens.
              </p>
            </div>

            <div>
              <h4 className="font-semibold">Safety & Trust</h4>
              <p className="text-gray-600 text-sm">
                Community-vetted and secure environments.
              </p>
            </div>

            <div>
              <h4 className="font-semibold">Radical Accessibility</h4>
              <p className="text-gray-600 text-sm">
                Free and inclusive for everyone.
              </p>
            </div>
          </div>
        </div>

        <div className="relative">
  {/* IMAGE CARD */}
  <div className="h-[300px] rounded-xl rotate-3 overflow-hidden">
    <img
      src={community}
      className="w-full h-full object-cover"
      alt="community"
    />
  </div>

  {/* TESTIMONIAL */}
  <div className="absolute bottom-0 left-10 bg-white p-4 rounded-lg shadow-md w-[250px]">
    <p className="text-sm">
      “Finding the community group changed my experience of this city.”
    </p>
    <p className="text-xs mt-2 font-semibold">Sarah T.</p>
  </div>
</div>
<Footer></Footer>
    </div>
     </div>
  );
};

export default Home;