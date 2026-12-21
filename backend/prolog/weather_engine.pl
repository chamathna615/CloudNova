% Command-line engine (fallback mode, one process per request).
%   swipl weather_engine.pl <temp> <unit c|f> <humidity> <pressure> <wind km/h> <uv>
% Prints ONE JSON object on stdout.

:- use_module(library(main)).
:- use_module(library(http/json)).
:- use_module(weather_rules).

:- initialization(main, main).

main(Args) :-
    (   Args = [TS, US, HS, PS, WS, UVS],
        catch(maplist(atom_number, [TS, HS, PS, WS, UVS], [T0, H, P, W, UV]), _, fail),
        analyze(US, T0, H, P, W, UV, Result)
    ->  reply(Result)
    ;   reply(_{error: "invalid input"})
    ).

reply(Dict) :-
    json_write_dict(current_output, Dict, [width(0)]),
    nl.
