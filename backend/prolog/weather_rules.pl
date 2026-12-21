% Core weather rules (shared by the CLI engine and the HTTP service).
:- module(weather_rules, [analyze/7]).

fahrenheit_to_celsius(F, C) :- C is (F - 32) * 5 / 9.

to_celsius(c, T, T).
to_celsius(f, F, C) :- fahrenheit_to_celsius(F, C).

% ---------- Validation ----------
valid_humidity(H)   :- number(H), H >= 0, H =< 100.
valid_pressure(P)   :- number(P), P >= 800, P =< 1100.
valid_wind_speed(W) :- number(W), W >= 0.
valid_uv_index(UV)  :- number(UV), UV >= 0, UV =< 15.

% ---------- Conditions (first match wins) ----------
temp_condition(T, cold)          :- T < 10, !.
temp_condition(T, cool)          :- T < 20, !.
temp_condition(T, moderate_temp) :- T < 30, !.
temp_condition(T, warm)          :- T < 35, !.
temp_condition(_, hot).

rain_likelihood(H, P, rain)          :- H > 75, P < 1000, !.
rain_likelihood(H, P, possible_rain) :- H >= 50, P < 1015, !.
rain_likelihood(_, _, no_rain).

wind_condition(W, calm)   :- W < 5, !.
wind_condition(W, breezy) :- W < 20, !.
wind_condition(_, windy).

humidity_condition(H, dry)         :- H < 40, !.
humidity_condition(H, comfortable) :- H =< 60, !.
humidity_condition(_, humid).

uv_condition(UV, uv_low)       :- UV =< 2, !.
uv_condition(UV, uv_moderate)  :- UV =< 5, !.
uv_condition(UV, uv_high)      :- UV =< 7, !.
uv_condition(UV, uv_very_high) :- UV =< 10, !.
uv_condition(_, uv_extreme).

% ---------- Advice ----------
advice_item(rain,          _, _, "Take an umbrella or raincoat!").
advice_item(possible_rain, _, _, "Carry an umbrella just in case.").
advice_item(_, uv_high,      _, "Wear sunglasses, hat, and sunscreen.").
advice_item(_, uv_very_high, _, "Seek shade and apply sunscreen frequently.").
advice_item(_, uv_extreme,   _, "Avoid outdoor activities during peak sun hours.").
advice_item(_, _, windy,        "Secure loose items outside.").

advice(Rain, UV, Wind, Advice) :-
    findall(A, advice_item(Rain, UV, Wind, A), L),
    (   L == [] -> Advice = ["Enjoy your day!"] ; Advice = L ).

% ---------- Prediction ----------
predict(TempC, H, P, W, UV, _{
            temperature_c: T,
            temperature_condition: TempCond,
            rain: RainCond,
            wind: WindCond,
            humidity: HumidCond,
            uv: UVCond,
            advice: Advice }) :-
    T is round(TempC * 100) / 100,
    temp_condition(TempC, TempCond),
    rain_likelihood(H, P, RainCond),
    wind_condition(W, WindCond),
    humidity_condition(H, HumidCond),
    uv_condition(UV, UVCond),
    advice(RainCond, UVCond, WindCond, Advice).

%! analyze(+Unit, +Temp, +Humidity, +Pressure, +WindKmh, +UV, -ResultDict)
% Fails if any input is invalid.
analyze(Unit, T0, H, P, W, UV, Result) :-
    memberchk(Unit, [c, f]),
    number(T0),
    valid_humidity(H), valid_pressure(P), valid_wind_speed(W), valid_uv_index(UV),
    to_celsius(Unit, T0, TempC),
    predict(TempC, H, P, W, UV, Result).
