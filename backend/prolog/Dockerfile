FROM swipl:stable
WORKDIR /app
COPY weather_rules.pl weather_server.pl ./
EXPOSE 4000
CMD ["swipl", "/app/weather_server.pl"]
