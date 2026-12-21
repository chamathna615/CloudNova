% Persistent Prolog HTTP service (fast mode, no process start per request).
%   swipl weather_server.pl
% Env: PROLOG_PORT (default 4000), PROLOG_BIND (default localhost)
%   POST /predict  {"temperature":25,"unit":"c","humidity":80,"pressure":995,"windSpeed":12,"uvIndex":6}
%   GET  /health

:- use_module(library(http/thread_httpd)).
:- use_module(library(http/http_dispatch)).
:- use_module(library(http/http_json)).
:- use_module(weather_rules).

:- http_handler(root(predict), handle_predict, [method(post)]).
:- http_handler(root(health),  handle_health,  []).

:- initialization(run, main).

run :-
    (   getenv('PROLOG_PORT', PS) -> atom_number(PS, Port) ; Port = 4000 ),
    (   getenv('PROLOG_BIND', Host) -> true ; Host = localhost ),
    http_server(http_dispatch, [port(Host:Port)]),
    format(user_error, "Prolog weather service listening on ~w:~w~n", [Host, Port]),
    thread_get_message(_).   % keep the process alive

handle_health(_) :-
    reply_json_dict(_{status: "ok"}).

handle_predict(Request) :-
    catch(http_read_json_dict(Request, In), _, fail), !,
    (   analyze_dict(In, Out)
    ->  reply_json_dict(Out)
    ;   reply_json_dict(_{error: "invalid input"}, [status(400)])
    ).
handle_predict(_) :-
    reply_json_dict(_{error: "bad request"}, [status(400)]).

analyze_dict(In, Out) :-
    get_dict(unit, In, US), atom_string(U, US),
    get_dict(temperature, In, T),
    get_dict(humidity, In, H),
    get_dict(pressure, In, P),
    get_dict(windSpeed, In, W),
    get_dict(uvIndex, In, UV),
    analyze(U, T, H, P, W, UV, Out).
