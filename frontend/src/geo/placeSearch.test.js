import { composeAddress, isPhoneVerificationError, phoneVerificationMessage, searchAddressPlaces, searchUnverifiedNames, searchVerifiedPlaces } from "./placeSearch";

describe("place catalog search", () => {
  test("finds a verified Nouakchott district in French and Arabic", () => {
    const french = searchVerifiedPlaces({ city: "Nouakchott", query: "Sebkha" });
    const arabic = searchVerifiedPlaces({ city: "Nouakchott", query: "السبخة" });
    expect(french[0].name_fr).toBe("Sebkha");
    expect(arabic[0].wilaya).toBe("Nouakchott Ouest");
    expect(french[0].coordinates_verified).toBe(true);
  });

  test("keeps a documented neighborhood searchable without inventing a pin", () => {
    const matches = searchAddressPlaces({ city: "Nouakchott", query: "Ilot K" });
    const ilot = matches.find((place) => place.name_fr === "Ilot K");
    expect(ilot.status).toBe("verified_name");
    expect(ilot.moughataa).toBe("Tevragh Zeina");
    expect(ilot.lat).toBeNull();
  });

  test("keeps a sourced neighborhood searchable without a pin", () => {
    const matches = searchAddressPlaces({ city: "Nouakchott", query: "Socogim" });
    const socogim = matches.find((place) => place.name_fr === "Socogim");
    expect(socogim.status).toBe("verified_name");
    expect(socogim.moughataa).toBe("Ksar");
    expect(socogim.lat).toBeNull();
    expect(searchVerifiedPlaces({ city: "Nouakchott", query: "Socogim" }).some((place) => place.name_fr === "Socogim")).toBe(false);
  });

  test("adds a reviewed place without treating a private coordinate as official", () => {
    const matches = searchAddressPlaces({
      city: "Aleg",
      query: "Quartier proposé",
      extraPlaces: [
        {
          id: "suggestion-1",
          city: "Aleg",
          name_fr: "Quartier proposé",
          name_ar: "",
          moughataa: "",
          kind: "neighborhood",
          verified: true,
          coordinates_verified: false,
          lat: null,
          lng: null,
        },
      ],
    });
    expect(matches[0].status).toBe("verified_name");
    expect(matches[0].lat).toBeNull();
  });

  test("does not assign a coordinate to an unverified research name", () => {
    expect(searchUnverifiedNames({ city: "Nouakchott", query: "PK 17" }).some((item) => item.name === "PK 17")).toBe(true);
    expect(searchVerifiedPlaces({ city: "Nouakchott", query: "PK 17" })).toEqual([]);
  });

  test("keeps a manual address inside the delivery field limit", () => {
    const label = composeAddress({
      city: "Nouakchott",
      moughataa: "Tevragh Zeina",
      neighborhood: "Maison privée non publiée",
      exact: "Villa 12",
      landmark: "near the corner",
    });
    expect(label).toContain("Maison privée");
    expect(label.length).toBeLessThanOrEqual(255);
  });
});

describe("delivery phone verification copy", () => {
  test("translates the confirmation message and recognizes the API error", () => {
    expect(phoneVerificationMessage("fr")).toBe(
      "Veuillez vérifier votre numéro de téléphone avant de commander une livraison."
    );
    expect(phoneVerificationMessage("ar")).toBe("يرجى التحقق من رقم هاتفك قبل طلب خدمة التوصيل.");
    expect(phoneVerificationMessage("en")).toBe("Please verify your phone number before requesting a delivery.");
    expect(isPhoneVerificationError("Verify your phone number before requesting a delivery.")).toBe(true);
  });
});
