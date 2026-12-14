import { useState } from "react";
import { View, Text } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { referenceCovers, type Book } from "@books/api-client";
import artwork from "../../../assets/home/premium-bookstore-reference.png";

export function BookCover({ book, width }: { book: Book; width: number }) {
  const [failed, setFailed] = useState(false);
  const height = width * 1.45;
  const reference = referenceCovers[book.slug];
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={book.cover_alt_text ?? book.title + " cover"}
      style={{
        width,
        height,
        overflow: "hidden",
        borderRadius: 4,
        backgroundColor: "#063d3b",
      }}
    >
      {book.cover_url && !failed ? (
        <Image
          source={{ uri: book.cover_url }}
          contentFit="cover"
          onError={() => setFailed(true)}
          style={{ width, height }}
          accessible={false}
          transition={180}
        />
      ) : reference ? (
        <Image
          source={artwork}
          accessible={false}
          contentFit="fill"
          style={{
            position: "absolute",
            width: (1190 * width) / 120,
            height: (1322 * height) / 168,
            left: (-reference[0] * width) / 120,
            top: (-reference[1] * height) / 168,
          }}
        />
      ) : (
        <LinearGradient
          colors={["#14585a", "#052d35"]}
          style={{
            flex: 1,
            padding: width * 0.1,
            justifyContent: "space-around",
            alignItems: "center",
          }}
        >
          <Text
            style={{
              color: "#e8c58a",
              fontSize: Math.max(6, width * 0.045),
              letterSpacing: 1,
            }}
          >
            PINE BOOK PUBLISHING
          </Text>
          <Text
            style={{
              fontFamily: "PineDisplay",
              color: "#fff5dc",
              fontSize: width * 0.13,
              textAlign: "center",
            }}
          >
            {book.title}
          </Text>
          <Text
            style={{
              color: "#fff5dc",
              fontSize: Math.max(7, width * 0.055),
              textAlign: "center",
            }}
          >
            {book.authors.map((a) => a.name).join(", ")}
          </Text>
        </LinearGradient>
      )}
    </View>
  );
}
