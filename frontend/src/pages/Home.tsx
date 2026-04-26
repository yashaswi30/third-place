import PlaceCarousel from "@/components/PlaceCarousel";
import community from "@/assets/community.jpg";
import LandingHero from "@/components/LandingHero";

const Home = () => {
  return (
    <div className="bg-[#f5f2ea]">
      <div className="bg-[#f5f2ea]">
        <LandingHero />
      </div>

      <div className="pt-2 mb-2">
        <PlaceCarousel />
      </div>

      <section className="bg-[#f5f2ea] px-6 py-20 md:px-12 lg:px-16">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-2 md:items-start">
          <div>
            

            <h2 className="max-w-md text-5xl font-bold leading-[0.95] text-[#0f3b2f] md:text-6xl">
              What is a
              <br />
              Third Place?
            </h2>
            <p className="mb-3 text-xs uppercase font-bold tracking-[0.3em] text-[#c57b4f]">
              The Philosophy
            </p>
          </div>

          <div className="md:pl-8">
            <div className="border-l-4 border-[#f2a36b] pl-6 text-lg leading-9 text-[#2d3a35]/90 italic">
              &ldquo;The third place is a generic designation for public spaces
              that host informal, voluntary gatherings beyond home and
              work.&rdquo;
            </div>
          </div>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="relative rounded-[28px] bg-[#eceae5] p-8 shadow-sm">
            <div className="mb-12 flex justify-between items-start">
              <div className="h-14 w-14 flex items-center justify-center rounded-full bg-[#c6e5d2]">
                🏠
              </div>
              <span className="text-7xl font-bold text-[#d6d8d2]">01</span>
            </div>

            <h3 className="text-2xl font-semibold text-[#0f3b2f]">
              The First Place
            </h3>

            <p className="mt-4 text-[#46524d] leading-7">
              Your private sanctuary. The home is where you rest, recharge, and
              maintain your identity.
            </p>

            <span className="mt-6 inline-block rounded-full bg-[#c6e5d2] px-4 py-1 text-xs uppercase tracking-widest text-[#0f3b2f]">
              Domestic Realm
            </span>
          </div>

          <div className="relative rounded-[28px] bg-[#eceae5] p-8 shadow-sm">
            <div className="mb-12 flex justify-between items-start">
              <div className="h-14 w-14 flex items-center justify-center rounded-full bg-[#dfd7c4]">
                💼
              </div>
              <span className="text-7xl font-bold text-[#d6d8d2]">02</span>
            </div>

            <h3 className="text-2xl font-semibold text-[#0f3b2f]">
              The Second Place
            </h3>

            <p className="mt-4 text-[#46524d] leading-7">
              Your professional environment where work and structured
              interactions take place.
            </p>

            <span className="mt-6 inline-block rounded-full bg-[#dfd7c4] px-4 py-1 text-xs uppercase tracking-widest text-[#0f3b2f]">
              Productive Realm
            </span>
          </div>

          <div className="relative rounded-[28px] bg-[#f7e9df] border border-[#ecd7c7] p-8 shadow-sm">
            <div className="mb-12 flex justify-between items-start">
              <div className="h-14 w-14 flex items-center justify-center rounded-full bg-[#a55b25] text-white">
                🌿
              </div>
              <span className="text-7xl font-bold text-[#e3cfc3]">03</span>
            </div>

            <h3 className="text-2xl font-semibold text-[#a55b25]">
              The Third Place
            </h3>

            <p className="mt-4 text-[#8b5a38] leading-7">
              The social anchor of community life. Spaces like parks and
              libraries that enable connection and belonging.
            </p>

            <span className="mt-6 inline-block rounded-full bg-[#efc7ad] px-4 py-1 text-xs uppercase tracking-widest text-[#8b4f25]">
              Communal Realm
            </span>
          </div>
        </div>
      </section>

      <div className="px-10 mt-20 grid grid-cols-2 gap-10">
        <div>
          <h2 className="text-5xl font-bold leading-[0.95] mb-3">
            Creating the{" "}
            <span className="text-green-700">Hearth</span> of the Modern
            Neighborhood.
          </h2>

          <div className="mt-6 space-y-6">
            <div>
              <h4 className="text-2xl font-semibold text-[#0f3b2f]">
                Social Connection
              </h4>
              <p className="mt-3 text-[#46524d] leading-4">
                Break the isolation of digital screens.
              </p>
            </div>

            <div>
              <h4 className="text-2xl font-semibold text-[#0f3b2f]">
                Safety &amp; Trust
              </h4>
              <p className="mt-3 text-[#46524d] leading-4">
                Community-vetted and secure environments.
              </p>
            </div>

            <div>
              <h4 className="text-2xl font-semibold text-[#0f3b2f]">
                Radical Accessibility
              </h4>
              <p className="mt-3 text-[#46524d] leading-4">
                Free and inclusive for everyone.
              </p>
            </div>
          </div>
        </div>

        <div className="relative sm:max-w-[320px] lg:max-w-none">
          <div className="h-[260px] sm:h-[320px] lg:h-[300px] rounded-xl rotate-3 overflow-hidden ">
            <img
              src={community}
              className="w-full h-full object-cover"
              alt="Community gathering at a third place"
            />
          </div>

          <div className="absolute bottom-0 left-10 bg-white p-4 rounded-lg shadow-md sm:w-[250px] lg:bottom-0 lg:left-10 lg:translate-x-0">
            <p className="text-sm leading-6 text-[#1f312d]">
              &ldquo;Finding the community group changed my experience of this
              city.&rdquo;
            </p>
            <p className="text-xs mt-2 font-semibold">Sarah T.</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Home;