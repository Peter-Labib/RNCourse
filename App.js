import React, { useState, useRef } from "react";
import { View, Text, Button, StyleSheet, Alert, StatusBar } from "react-native";
import * as Location from "expo-location";

// Tariff (example values - make configurable later)
const START_FARE = 13.5; // base fare
const DISTANCE_RATE = 3; // per km
const WAITING_RATE = 0.5; // per minute
const CROSSOVER_SPEED_KMH = 20; // if speed >= this, count distance, otherwise count waiting time
const MAX_REALISTIC_SPEED_KMH = 200; // filter out GPS jumps

export default function App() {
  const [isTracking, setIsTracking] = useState(false);
  const [distance, setDistance] = useState(0);
  const [waitingMinutes, setWaitingMinutes] = useState(0);
  const [totalPrice, setTotalPrice] = useState(0);

  const locationSubscription = useRef(null);
  const lastLocation = useRef(null);

  const calculateDistance = (prev, current) => {
    const toRad = (value) => (value * Math.PI) / 180;

    const R = 6371; // Earth radius in km
    const dLat = toRad(current.latitude - prev.latitude);
    const dLon = toRad(current.longitude - prev.longitude);

    const lat1 = toRad(prev.latitude);
    const lat2 = toRad(current.latitude);

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.sin(dLon / 2) *
        Math.sin(dLon / 2) *
        Math.cos(lat1) *
        Math.cos(lat2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c; // Distance in KM
  };

  const startRide = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();

    if (status !== "granted") {
      Alert.alert("Permission denied");
      return;
    }

    setDistance(0);
    setWaitingMinutes(0);
    setTotalPrice(0);
    setIsTracking(true);
    // clear last location to avoid large time deltas from previous ride
    lastLocation.current = null;

    locationSubscription.current = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: 3000,
        distanceInterval: 1,
      },
      (location) => {
        const { latitude, longitude } = location.coords;
        const timestamp = location.timestamp || Date.now();

        if (lastLocation.current && lastLocation.current.timestamp) {
          const prev = lastLocation.current;
          const d = calculateDistance(prev, { latitude, longitude }); // km
          const timeDeltaSec = Math.max((timestamp - prev.timestamp) / 1000, 0.001);
          const speedKmh = d * 3600 / timeDeltaSec; // km/h

          // Simple GPS jump filter
          if (speedKmh < MAX_REALISTIC_SPEED_KMH && d < 5) {
            if (speedKmh >= CROSSOVER_SPEED_KMH) {
              setDistance((prevKm) => {
                const newKm = prevKm + d;
                const waitingMin = waitingMinutes;
                setTotalPrice(
                  START_FARE + newKm * DISTANCE_RATE + waitingMin * WAITING_RATE
                );
                return newKm;
              });
            } else {
              // count waiting time while slow/stopped (minutes)
              setWaitingMinutes((prevMin) => {
                const deltaMin = timeDeltaSec / 60;
                const newMin = prevMin + deltaMin;
                setTotalPrice(
                  START_FARE + distance * DISTANCE_RATE + newMin * WAITING_RATE
                );
                return newMin;
              });
            }
          }
        }

        lastLocation.current = { latitude, longitude, timestamp };
      }
    );
  };

  const endRide = () => {
    if (locationSubscription.current) {
      locationSubscription.current.remove();
      locationSubscription.current = null;
    }

    setIsTracking(false);

    // use latest waitingMinutes state (already in minutes)
    const waitingMin = waitingMinutes;
    const total = START_FARE + distance * DISTANCE_RATE + waitingMin * WAITING_RATE;
    setTotalPrice(total);

    // clear last location to avoid large jump on next ride
    lastLocation.current = null;

    Alert.alert(
      "Ride Finished",
      `Distance: ${distance.toFixed(2)} km\nWaiting: ${waitingMin.toFixed(2)} min\nTotal Price: E£${total.toFixed(2)}`
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />
      <Text style={styles.title}>Taxi Meter</Text>

      <Text style={styles.info}>Distance: {distance.toFixed(2)} km</Text>

      <Text style={styles.info}>
        Waiting: {waitingMinutes.toFixed(2)} min
      </Text>

      <Text style={styles.info}>
        Current Price: E£ {(START_FARE + distance * DISTANCE_RATE + waitingMinutes * WAITING_RATE).toFixed(2)}
      </Text>

      {!isTracking ? (
        <Button title="Start Ride" onPress={startRide} />
      ) : (
        <Button title="End Ride" onPress={endRide} color="red" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#ffffff",
  },
  title: {
    fontSize: 28,
    marginBottom: 20,
  },
  info: {
    fontSize: 18,
    marginBottom: 10,
  },
});
