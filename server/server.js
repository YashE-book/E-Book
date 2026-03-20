var mysql = require("mysql");
var express = require("express");
var cors = require("cors");
const bodyParser = require("body-parser");
const multer = require("multer");
const { response } = require("express");
const nodemailer = require("nodemailer");
const Razorpay = require('razorpay');
const crypto = require('crypto');
require("dotenv").config();


var app = express();
app.use(express.json());
app.use("/public", express.static("public"));
app.use(cors());
app.use(bodyParser.json());

var con = mysql.createConnection({
  host: "localhost",
  user: "root",
  password: "",
  database: "e-book",
});

// Connect to MySQL
con.connect(function (err) {
  if (err) throw err;
  console.log("Connected to MySQL Server!");
});

// Create a new instance of Razorpay
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,   // Ensure these env variables are set
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});


// ✅ Create Order API
app.post("/api/create-order", async (req, res) => {
try {
    const { amount, currency, receipt } = req.body;

    const options = {
        amount: amount * 100, // Convert to paise (₹1 = 100 paise)
        currency,
        receipt,
        payment_capture: 1,
    };

    const order = await razorpay.orders.create(options);
    res.json({ success: true, order });
} catch (error) {
    console.error("Error creating order:", error);
    res.status(500).json({ success: false, error: "Failed to create order" });
}
});

// ✅ Verify Payment API
// Change according to your system's status codes



// app.post("/api/verify-payment", async (req, res) => {
//     try {
//         const { razorpay_order_id, razorpay_payment_id, razorpay_signature, userId, qty, totalAmount } = req.body;

//         console.log("Received from frontend:", req.body);

//         const body = razorpay_order_id + "|" + razorpay_payment_id;
//         const generatedSignature = crypto
//             .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
//             .update(body)
//             .digest("hex");

//         console.log("Generated Signature:", generatedSignature);
//         console.log("Received Signature:", razorpay_signature);

//         if (generatedSignature === razorpay_signature) {
//             console.log("✅ Payment verified successfully!");
            
//             con.query(
//                 "INSERT INTO tbl_order (user_id, order_no, book_qty, order_status) VALUES (?, ?, ?, ?)",
//                 [userId, razorpay_order_id, qty, 1],
//                 (err, result) => {
//                     if (err) {
//                         console.error("Database error:", err);
//                         return res.status(500).json({ success: false, error: "Database error" });
//                     }
//                     res.json({ success: true, message: "Payment verified and order placed" });
//                 }
//             );
//         } else {
//             console.error("❌ Invalid Signature! Payment verification failed.");
//             res.status(400).json({ success: false, error: "Invalid signature" });
//         }
//     } catch (error) {
//         console.error("Error verifying payment:", error);
//         res.status(500).json({ success: false, error: "Payment verification failed" });
//     }
// });

// verify-payment

app.post("/api/verify-payment", async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      userId,
      cart,
      totalAmount,
    } = req.body;

    console.log("Received from frontend:", req.body);

    // Check if the cart array is defined
    if (!cart || !Array.isArray(cart) || cart.length === 0) {
      return res.status(400).json({ success: false, message: "Cart data is missing or invalid" });
    }

    const body = razorpay_order_id + "|" + razorpay_payment_id;
    const generatedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(body)
      .digest("hex");

    if (generatedSignature === razorpay_signature) {
      console.log("✅ Payment verified successfully!");

      // Insert each item in the cart into the tbl_order table
      const orderItems = cart.map((item) => [
        userId,
        razorpay_order_id,
        item.book_qty,
        item.book_id,
        1, // Order status
      ]);

      const insertOrderQuery = `
        INSERT INTO tbl_order (user_id, order_no, book_qty, book_id, order_status)
        VALUES ?
      `;

      con.query(insertOrderQuery, [orderItems], (err, result) => {
        if (err) {
          console.error("Database error while inserting order:", err);
          return res.status(500).json({ success: false, error: "Database error during order insert" });
        }

        // Delete cart items after successful order placement
        const deleteCartQuery = "DELETE FROM add_cart WHERE U_id = ?";
        con.query(deleteCartQuery, [userId], (deleteError) => {
          if (deleteError) {
            console.error("Error deleting cart items:", deleteError);
            return res.status(500).json({ success: false, message: "Error clearing cart" });
          }

          console.log("Cart cleared successfully");
          return res.json({ success: true, message: "Payment verified, order placed, and cart cleared" });
        });
      });
    } else {
      console.error("❌ Invalid Signature! Payment verification failed.");
      return res.status(400).json({ success: false, error: "Invalid signature" });
    }
  } catch (error) {
    console.error("Error verifying payment:", error);
    return res.status(500).json({ success: false, error: "Payment verification failed" });
  }
});


// Insert Book Category Endpoint
app.post("/api/insertbookcategory", (req, res) => {
  const bcategory_name = req.body.bcategory_name;
  const bcategory_desc = req.body.bcategory_desc;

  if (!bcategory_name || !bcategory_desc) {
    return res.status(400).send({ message: "Please fill all required fields." });
  }

  const query =
    "INSERT INTO tbl_book_category(bcategory_name, bcategory_desc) VALUES (?, ?)";

  con.query(query, [bcategory_name, bcategory_desc], (err, result) => {
    if (err) {
      console.error("Database Error: ", err);
      return res
        .status(500)
        .send({ message: "An internal server error occurred. Please try again later." });
    }
    res.status(201).send({ message: "Data inserted successfully", result });
  });
});

// Insert Book Endpoint
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "public/upload");
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + "-" + file.originalname);
  },
});

var upload = multer({ storage: storage });
var multi = upload.fields([{ name: 'image' }, { name: 'PDF' }]);

app.post("/api/addbookdata", multi, (req, res) => {
  const bcategory_id = req.body.bcategory_id;
  const book_name = req.body.book_name;
  const book_price = req.body.book_price;
  const image = req.files.image[0].filename;
  const PDF = req.files.PDF[0].filename;
  const book_desc = req.body.book_desc;
  const author_name = req.body.author_name;
  const publish_date = req.body.publish_date;
  const publisher_name = req.body.publisher_name;


  if (!bcategory_id || !book_name || !book_price || !image ||!PDF || !book_desc || !author_name || !publish_date || !publisher_name) {
    return res.status(400).send({ message: "Please fill all required fields." });
  }

  const query =
    "INSERT INTO tbl_book(bcategory_id, book_name, book_price, book_image, book_pdf, book_desc, author_name, publish_date,publisher_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)";

  con.query(
    query,
    [bcategory_id, book_name, book_price, image, PDF, book_desc, author_name, publish_date , publisher_name ],
    (err, result) => {
      if (err) {
        console.error("Database Error: ", err);
        return res
          .status(500)
          .send({ message: "An internal server error occurred. Please try again later." });
      }
      res.status(201).send({ message: "Data inserted successfully", result });
    });
});

// Insert Course Category Endpoint
app.post("/api/insertcoursecategory", (req, res) => {
  const c_category_name = req.body.c_category_name;
  const c_category_desc = req.body.c_category_desc;

  if (!c_category_name || !c_category_desc) {
    return res.status(400).send({ message: "Please fill all required fields." });
  }

  const query =
    "INSERT INTO tbl_course_category(c_category_name, c_category_desc) VALUES (?, ?)";

  con.query(query, [c_category_name, c_category_desc], (err, result) => {
    if (err) {
      console.error("Database Error: ", err);
      return res
        .status(500)
        .send({ message: "An internal server error occurred. Please try again later." });
    }
    res.status(201).send({ message: "Data inserted successfully", result });
  });
});

// Insert Course Endpoint
const storage1 = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "public/upload");
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + "-" + file.originalname);
  },
});

var upload = multer({ storage: storage1 });
var multi = upload.fields([{ name: 'image' }]);

app.post("/api/addcoursedata", multi, (req, res) => {
  const c_category_id = req.body.c_category_id;
  const course_name = req.body.course_name;
  const course_price = req.body.course_price;
  const image = req.files.image[0].filename;
  const course_desc = req.body.course_desc;
  const course_duration = req.body.course_duration;


  if (!c_category_id || !course_name || !course_price || !image || !course_desc || !course_duration) {
    return res.status(400).send({ message: "Please fill all required fields." });
  }

  const query =
    "INSERT INTO tbl_course(c_category_id ,course_name, course_price, course_image, course_desc,course_duration) VALUES (?, ?, ?, ?, ?, ?)";

  con.query(
    query,
    [c_category_id, course_name, course_price, image, course_desc, course_duration],
    (err, result) => {
      if (err) {
        console.error("Database Error: ", err);
        return res
          .status(500)
          .send({ message: "An internal server error occurred. Please try again later." });
      }
      res.status(201).send({ message: "Data inserted successfully", result });
    });
});
// Insert Admin Login Endpoint

app.post('/api/adminlogin', (req, res) => {
  var admin_email = req.body.admin_email;
  var admin_pass = req.body.admin_pass;

  const query = "select * from admin_login where admin_email = ? and admin_pass = ?";
  con.query(query, [admin_email, admin_pass], (err, result) => {
    if (result.length > 0) {
      res.send(result);
    }
    else {
      res.send({ message: "invalid email or password" });
    }
  });
});
// Get Book Category Endpoint

app.get("/api/getbookcategory", (req, res) => {
  const ins = "SELECT * FROM tbl_book_category";

  con.query(ins, (err, result) => {

    res.send(result);
  });
});

// Get Course Category Endpoint
app.get("/api/getcoursecategory", (req, res) => {
  const ins = "SELECT * FROM tbl_course_category";

  con.query(ins, (err, result) => {

    res.send(result);
  });
});

// Get Book Endpoint
app.get("/api/getbook", (req, res) => {
  const ins = "SELECT * FROM tbl_book";

  con.query(ins, (err, result) => {

    res.send(result);
  });
});

// Get Course Endpoint

app.get("/api/getcourse", (req, res) => {
  const ins = "SELECT * FROM tbl_course";

  con.query(ins, (err, result) => {

    res.send(result);
  });
});

// Delete Book Endpoint
app.delete("/api/deletebook/:book_id", (req, res) => {
  const book_id = req.params.book_id;
  const query = "DELETE FROM tbl_book WHERE book_id = ?";

  con.query(query, [book_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error" });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Book not found" });
    }

    res.status(200).json({ message: "Book deleted successfully", result });
  });
});

// Delete Course Endpoint
app.delete("/api/deletecourse/:course_id", (req, res) => {
  const course_id = req.params.course_id;
  const query = "DELETE FROM tbl_course WHERE course_id = ?";

  con.query(query, [course_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error" });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "course not found" });
    }

    res.status(200).json({ message: "course deleted successfully", result });
  });
});

// Delete Book Category Endpoint
app.delete("/api/deletebookcategory/:bcategory_id", (req, res) => {
  const bcategory_id = req.params.bcategory_id;
  const query = "DELETE FROM tbl_book_category WHERE bcategory_id = ?";

  con.query(query, [bcategory_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error" });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Book not found" });
    }

    res.status(200).json({ message: "Book deleted successfully", result });
  });
});

// Delete Course Category Endpoint
app.delete("/api/deletecoursecategory/:c_category_id", (req, res) => {
  const c_category_id = req.params.c_category_id;
  console.log("Attempting to delete course category with ID:", c_category_id);
  const query = "DELETE FROM tbl_course_category WHERE c_category_id = ?";

  con.query(query, [c_category_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error", error: err });
    }

    if (result.affectedRows === 0) {
      console.warn("No course category found with the given ID:", c_category_id);
      return res.status(404).json({ message: "Course Category not found" });
    }

    console.log("Course Category deleted successfully:", c_category_id);
    res.status(200).json({ message: "Course Category deleted successfully", result });
  });
});


// Update Book Category Endpoint
app.post('/api/getbookcategorybyid', (req, res) => {
  const bcategory_id = req.body.bcategory_id;
  const query = "SELECT * FROM tbl_book_category WHERE bcategory_id = ?";

  con.query(query, [bcategory_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error" });
    }

    if (result.length === 0) {
      return res.status(404).json({ message: "Book Category not found" });
    }
    res.send(result[0]);


  });

});

// update book category

app.post('/api/updatebookcategory', (req, res) => {
  const bcategory_id = req.body.bcategory_id;
  const bcategory_name = req.body.bcategory_name;
  const bcategory_desc = req.body.bcategory_desc;

  const query = "UPDATE tbl_book_category SET bcategory_name = ?, bcategory_desc = ? WHERE bcategory_id = ?";

  con.query(query, [bcategory_name, bcategory_desc, bcategory_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).send({ error: 'An error occurred while updating the data.' });
    }

    if (result.affectedRows === 0) {
      return res.status(404).send({ message: 'Book Category not found' });
    }

    console.log(result);
    res.send({ message: "Book Category updated successfully", result });
  });
});

//Edit course
// Update Course Category Endpoint
app.post('/api/getcoursecategorybyid', (req, res) => {
  const c_category_id = req.body.c_category_id;
  const query = "SELECT * FROM tbl_course_category WHERE c_category_id = ?";

  con.query(query, [c_category_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error" });
    }

    if (result.length === 0) {
      return res.status(404).json({ message: "Course Category not found" });
    }
    res.send(result[0]);


  });

});

app.post('/api/updatecoursecategory', (req, res) => {
  const c_category_id = req.body.c_category_id;
  const c_category_name = req.body.c_category_name;
  const c_category_desc = req.body.c_category_desc;

  const query = "UPDATE tbl_course_category SET c_category_name = ?, c_category_desc = ? WHERE c_category_id = ?";

  con.query(query, [c_category_name, c_category_desc, c_category_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).send({ error: 'An error occurred while updating the data.' });
    }

    if (result.affectedRows === 0) {
      return res.status(404).send({ message: 'Course Category not found' });
    }

    console.log(result);
    res.send({ message: "Course Category updated successfully", result });
  });
});

// Update Book Endpoint

app.post('/api/getbookbyid', (req, res) => {
  const book_id = req.body.book_id;
  const query = "SELECT * FROM tbl_book WHERE book_id = ?";

  con.query(query, [book_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error" });
    }

    if (result.length === 0) {
      return res.status(404).json({ message: "Book Category not found" });
    }
    res.send(result[0]);


  });

});

// update book 
  // app.post("/api/updatebook", multi, (req, res) => {
  //   const { book_id, book_name, book_price, book_desc, author_name, publish_date , publisher_name } = req.body;

  //   let image = null;
  //   if (req.files && req.files.image) {
  //     image = req.files.image[0].filename;
  //   }

  //   const query = image
  //     ? "UPDATE tbl_book SET book_name = ?, book_price = ?, book_image = ?, book_desc = ?, author_name = ?, publish_date = ?, publisher_name = ? WHERE book_id = ?"
  //     : "UPDATE tbl_book SET book_name = ?, book_price = ?, book_desc = ?, author_name = ?, publish_date = ?, publisher_name = ? WHERE book_id = ?";

  //   const params = image
  //     ? [book_name, book_price, image, book_desc, author_name, publish_date, publisher_name, book_id]
  //     : [book_name, book_price, book_desc, author_name, publish_date, publisher_name, book_id];

  //   con.query(query, params, (err, result) => {
  //     if (err) {
  //       console.error("Error executing query: ", err);
  //       return res.status(500).send({ error: 'An error occurred while updating the data.' });
  //     } else {
  //       res.send({ message: "Book updated successfully", result });
  //     }
  //   });
  // });

  // Update Book Endpoint
  const storage2 = multer.diskStorage({
    destination: function (req, file, cb) {
      cb(null, "public/upload");
    },
    filename: function (req, file, cb) {
      cb(null, Date.now() + "-" + file.originalname);
    },
  });
  
  var upload = multer({ storage: storage2 });
  var multi = upload.fields([{ name: "image", maxCount: 1 }, { name: "book_pdf", maxCount: 1 }]);
  
  app.post("/api/updatebook", multi, (req, res) => {
    const { book_id, book_name, book_price, book_desc, author_name, publish_date, publisher_name } = req.body;
  
    let image = req.files["image"] ? req.files["image"][0].filename : null;
    let book_pdf = req.files["book_pdf"] ? req.files["book_pdf"][0].filename : null;
  
    let query = "UPDATE tbl_book SET book_name = ?, book_price = ?, book_desc = ?, author_name = ?, publish_date = ?, publisher_name = ?";
    let params = [book_name, book_price, book_desc, author_name, publish_date, publisher_name];
  
    if (image) {
      query += ", book_image = ?";
      params.push(image);
    }
  
    if (book_pdf) {
      query += ", book_pdf = ?";
      params.push(book_pdf);
    }
  
    query += " WHERE book_id = ?";
    params.push(book_id);
  
    con.query(query, params, (err, result) => {
      if (err) {
        console.error("Error executing query: ", err);
        return res.status(500).send({ error: "An error occurred while updating the data." });
      } else {
        res.send({ message: "Book updated successfully", result });
      }
    });
  });
  


//Update Course Endpoint
app.post('/api/getcoursebyid', (req, res) => {
  const course_id = req.body.course_id;
  const query = "SELECT * FROM tbl_course WHERE course_id = ?";

  con.query(query, [course_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error" });
    }

    if (result.length === 0) {
      return res.status(404).json({ message: "Course not found" });
    }
    res.send(result[0]);


  });

});


//Update Course
app.post("/api/updatecourse", multi, (req, res) => {
  const { course_id, course_name, course_price, course_desc, course_duration } = req.body;

  let image = null;
  if (req.files && req.files.image) {
    image = req.files.image[0].filename;
  }

  const query = image
    ? "UPDATE tbl_course SET course_name = ?, course_price = ?, course_image = ?, course_desc = ?, course_duration = ? WHERE course_id = ?"
    : "UPDATE tbl_course SET course_name = ?, course_price = ?, course_desc = ?, course_duration = ? WHERE course_id = ?";

  const params = image
    ? [course_name, course_price, image, course_desc, , course_duration, course_id]
    : [course_name, course_price, course_desc, course_duration, course_id];

  con.query(query, params, (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).send({ error: 'An error occurred while updating the data.' });
    } else {
      res.send({ message: "Course updated successfully", result });
    }
  });
});


// 
//total-Book-categories
app.get('/api/total-book-categories', (req, resp) => {
  const ins = "SELECT COUNT(bcategory_id) as count FROM tbl_book_category";
  con.query(ins, (err, result) => {
    console.log(result);
    resp.send(result);
  });
});
//total-Book
app.get('/api/total-book', (req, resp) => {
  const ins = "SELECT COUNT(book_id) as count FROM tbl_book";
  con.query(ins, (err, result) => {
    console.log(result);
    resp.send(result);
  });
});

//total-course-categories
app.get('/api/total-course-categories', (req, resp) => {
  const ins = "SELECT COUNT(c_category_id) as count FROM tbl_course_category";
  con.query(ins, (err, result) => {
    console.log(result);
    resp.send(result);
  });
});

//total-course
app.get('/api/total-course', (req, resp) => {
  const ins = "SELECT COUNT(course_id) as count FROM tbl_course";
  con.query(ins, (err, result) => {
    console.log(result);
    resp.send(result);
  });
});

// update password
app.post("/api/updatepassword", (req, resp) => {
  const { admin_email, old_password, new_password } = req.body;

  // Validate input fields
  if (!admin_email || !old_password || !new_password) {
    return resp.status(400).send({ message: "All fields are required" });
  }

  // Query to check if user exists
  const query = "SELECT * FROM admin_login WHERE admin_email = ?";
  con.query(query, [admin_email], (err, result) => {
    if (err) {
      return resp.status(500).send({ message: "Error checking the user" });
    }

    // Check if user exists
    if (result.length === 0) {
      return resp.status(404).send({ message: "User not found" });
    }

    const user = result[0];

    // Verify if the old password matches the stored password
    if (user.admin_pass !== old_password) {
      return resp.status(400).send({ message: "Current password is incorrect" });
    }

    // Update the password in the database
    const updateQuery =
      "UPDATE admin_login SET admin_pass = ? WHERE admin_email = ?";
    con.query(updateQuery, [new_password, admin_email], (updateErr, updateResult) => {
      if (updateErr) {
        return resp.status(500).send({ message: "Error updating the password" });
      }

      resp.send({ message: "Password changed successfully" });
    });
  });
});

// User Registration Endpoint
app.post('/api/register', (req, res) => {
  const { fullName, mobileNumber, gender, email, password, dateOfBirth, address, userType } = req.body;

  // Validate required fields
  if (![fullName, mobileNumber, gender, email, password, dateOfBirth, address, userType].every(Boolean)) {
    return res.status(400).json({ message: "All fields are required" });
  }

  // Validate mobile number (must be exactly 10 digits)
  if (!/^\d{10}$/.test(mobileNumber)) {
    return res.status(400).json({ message: "Mobile number must be exactly 10 digits" });
  }

  // Validate password (exactly 6 characters: numbers, letters, or symbols)
  if (!/^[A-Za-z0-9!@#$%^&*]{6}$/.test(password)) {
    return res.status(400).json({ message: "Password must be exactly 6 characters (letters, numbers, or symbols)" });
  }

  const registrationDate = new Date().toISOString().split('T')[0];

  const query = `
    INSERT INTO user_registration 
    (U_name, U_DOB, U_Mo_Num, U_Add, U_Gender, U_Type, U_Email, U_Password, U_DORegistration, U_status) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

  con.query(query, [fullName, dateOfBirth, mobileNumber, address, gender, userType, email, password, registrationDate, 'Active'], (err, result) => {
    if (err) {
      console.error('Database error:', err);
      return res.status(500).json({ message: "Server error. Please try again later." });
    }
    res.status(201).json({ success: true, message: "User registered successfully" });
  });
});


// User Login Endpoint
// app.post('/api/loginprocess', (req, res) => {
//   const { email, password } = req.body;

//   const query = "select * from user_registration where U_Email = ? and U_Password = ?";
//   con.query(query, [email, password], (err, results) => {
//     if (err) {
//       console.error("Error executing query:", err);
//       return res.status(500).json({ message: "Internal server error" });
//     }

//     if (results.length === 0) {
//       return res.status(401).json({ message: "Invalid email or password" });
//     }

//     const user = results[0];

//     if (user.U_status === "blocked") {
//       return res.status(403).json({ message: "Your account is blocked. Contact support." });
//     }

//     res.status(200).json({ message: "Login successful", user });
//   });
// });


// User Login Endpoint
// User Login Endpoint

app.post('/api/loginprocess', (req, res) => {
  const { email, password } = req.body;

  const query = "select * from user_registration where U_Email = ? and U_Password = ?";
  con.query(query, [email, password], (err, result) => {
    if (result.length > 0) {
      res.send(result);
    } else {
      res.send({ message: "wrong email id or password" });
    }
  });
});
//
app.post('/api/getbookbycategory', (req, res) => {
  const bcategory_id = req.body.bcategory_id;
  const query = "SELECT * FROM tbl_book WHERE bcategory_id = ?";

  con.query(query, [bcategory_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error" });
    }

    if (result.length === 0) {
      return res.status(404).json({ message: "Book not found" });
    }
    res.send(result);


  });

});

//
app.post('/api/getcoursebycategory', (req, res) => {
  const c_category_id = req.body.c_category_id;
  const query = "SELECT * FROM tbl_course WHERE c_category_id = ?";

  con.query(query, [c_category_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error" });
    }

    if (result.length === 0) {
      return res.status(404).json({ message: "Book not found" });
    }
    res.send(result);


  });

});

// Add to Cart
app.post('/api/addtocart', (req, res) => {
  const { book_id, U_id } = req.body;
  const book_qty = 1;

  const checkquery = "SELECT * FROM add_cart WHERE book_id = ? AND U_id = ?";
  con.query(checkquery, [book_id, U_id], (checkerror, checkresult) => {
    if (checkerror) {
      return res.status(500).json({ error: "Failed to check the cart" });
    }
    if (checkresult.length > 0) {
      return res.status(400).json({ error: "Book already added to the cart" });
    }

    // If not in the cart, insert the new item
    const query = "INSERT INTO add_cart (book_id, U_id, book_qty) VALUES (?, ?, ?)";
    con.query(query, [book_id, U_id, book_qty], (error, result) => {
      if (error) {
        return res.status(500).json({ error: "Failed to add the book to the cart" });
      }
      res.status(200).json({ message: "Book added to the cart successfully" });
    });
  });
});

// Get Cart Data
app.post('/api/getcartdata', (req, res) => {
  const { U_id } = req.body;

  const query = `
    SELECT a.*, b.*
    FROM add_cart AS a
    INNER JOIN tbl_book AS b ON a.book_id = b.book_id
    WHERE a.U_id = ?
  `;

  con.query(query, [U_id], (err, result) => {
    if (err) {
      return res.status(500).json({ message: "Failed to fetch cart data" });
    }

    if (result.length === 0) {
      return res.status(404).json({ message: "No books in the cart" });
    }
    res.status(200).send(result);
  });
});


// Delete Book Endpoint
app.delete("/api/deletecart/:cart_id", (req, res) => {
  const cart_id = req.params.cart_id;
 // console.log("Attempting to delete book with ID:", book_id);
  const query = "DELETE FROM add_cart WHERE cart_id = ?";

  con.query(query, [cart_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error", error: err });
    }

    if (result.affectedRows === 0) {
      //console.warn("No book found with the given ID:", cart_id);
      return res.status(404).json({ message: "Book not found" });
    }

    //console.log("Deleted successfully:", book_id);
    res.status(200).json({ message: "Deleted successfully", result });
  });
}); 

// Update Book Quantity Endpoint
app.post("/api/updatecart", (req, res) => {
  const { cart_id, book_qty } = req.body;

  const query = "UPDATE add_cart SET book_qty = ? WHERE cart_id = ?";

  con.query(query, [book_qty, cart_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error", error: err });
    }

    if (result.affectedRows === 0) {
      console.warn("No cart item found with the given ID:", cart_id);
      return res.status(404).json({ message: "Cart item not found" });
    }

    console.log("Quantity updated successfully for cart ID:", cart_id);
    res.status(200).json({ message: "Quantity updated successfully", result });
  });
});

//
app.post("/api/updatecart/subtract", (req, res) => {
  const { cart_id } = req.body;

  // First, get the current quantity
  const getQuery = "SELECT book_qty FROM add_cart WHERE cart_id = ?";

  con.query(getQuery, [cart_id], (err, result) => {
    if (err) {
      console.error("Error fetching cart item: ", err);
      return res.status(500).json({ message: "Server error", error: err });
    }

    if (result.length === 0) {
      return res.status(404).json({ message: "Cart item not found" });
    }

    const currentQty = result[0].book_qty;

    if (currentQty <= 1) {
      return res.status(400).json({ message: "Quantity cannot be less than 1" });
    }

    // Update the quantity by subtracting 1
    const updateQuery = "UPDATE add_cart SET book_qty = ? WHERE cart_id = ?";
    const newQty = currentQty - 1;

    con.query(updateQuery, [newQty, cart_id], (err, updateResult) => {
      if (err) {
        console.error("Error updating quantity: ", err);
        return res.status(500).json({ message: "Server error", error: err });
      }

      res.status(200).json({ 
        message: "Quantity updated successfully", 
        newQty: newQty 
      });
    });
  });
});

// subscribe
// 📌 API to Handle Course Subscription



// Get Subscription Data API
app.post("/api/getsubdata", (req, res) => {
  const { U_id } = req.body;
  const query = "SELECT a.sub_id, a.user_id, a.course_id, b.course_name, b.course_price, b.course_image FROM tbl_sub AS a INNER JOIN tbl_course AS b ON a.course_id = b.course_id WHERE a.user_id = ?";
  
  con.query(query, [U_id], (err, result) => {
    if (err) {
      return res.status(500).json({ error: "Failed to fetch subscription data" });
    }
    if (result.length === 0) {
      return res.status(404).json({ error: "No subscriptions found" });
    }
    res.status(200).send(result);
  });
});

// Delete Subscription API
app.delete("/api/deletesub/:sub_id", (req, res) => {
  const sub_id = req.params.sub_id;
  const query = "DELETE FROM tbl_sub WHERE sub_id = ?";

  con.query(query, [sub_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error" });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Subscription not found" });
    }

    res.status(200).json({ message: "Subscription deleted successfully", result });
  });
});
 

// // Add Subscription API
// app.post("/api/addtosub", (req, res) => {
//   const { course_id, user_id } = req.body;
//   if (!course_id || !user_id) {
//     return res.status(400).json({ error: "Course ID and User ID are required" });
//   }
  
//   const checkQuery = "SELECT * FROM tbl_sub WHERE user_id = ? AND course_id = ?";
//   con.query(checkQuery, [user_id, course_id], (err, results) => {
//     if (err) {
//       console.error("Database error:", err);
//       return res.status(500).json({ error: "Database error" });
//     }
//     if (results.length > 0) {
//       return res.status(409).json({ error: "Already subscribed" });
//     }
    
//     const insertQuery = "INSERT INTO tbl_sub (user_id, course_id) VALUES (?, ?)";
//     con.query(insertQuery, [user_id, course_id], (err, result) => {
//       if (err) {
//         console.error("Subscription error:", err);
//         return res.status(500).json({ error: "Subscription failed" });
//       }
//       res.status(200).json({ message: "Subscription successful" });
//     });
//   });
// });


// Manage user
app.get("/api/users", (req, res) => {
  const ins = "SELECT * FROM user_registration";

  con.query(ins, (err, result) => {

    res.send(result);
  });
});


// Get a single user by ID
app.get("/api/users/:id", (req, res) => {
  const sql = "SELECT * FROM user_registration WHERE U_id = ?";
  con.query(sql, [req.params.id], (err, result) => {
      if (err) return res.status(500).json({ error: err.message });
      if (result.length === 0) return res.status(404).json({ message: "User not found" });
      res.json(result[0]);
  });
});

// Add a new user
app.post("/api/users", (req, res) => {
  const { U_name, U_DOB, U_Mo_Num, U_Add, U_Gender, U_Type, U_Email, U_Password, U_DORegistration, U_status } = req.body;

  const sql = "INSERT INTO user_registration (U_name, U_DOB, U_Mo_Num, U_Add, U_Gender, U_Type, U_Email, U_Password, U_DORegistration, U_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
  
  con.query(sql, [U_name, U_DOB, U_Mo_Num, U_Add, U_Gender, U_Type, U_Email, U_Password, U_DORegistration, U_status], (err, result) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: "✅ User added successfully", userId: result.insertId });
  });
});

// Update user details
app.put("/api/users/:id", (req, res) => {
  const { U_name, U_DOB, U_Mo_Num, U_Add, U_Gender, U_Type, U_Email, U_Password, U_DORegistration, U_status } = req.body;

  const sql = "UPDATE user_registration SET U_name=?, U_DOB=?, U_Mo_Num=?, U_Add=?, U_Gender=?, U_Type=?, U_Email=?, U_Password=?, U_DORegistration=?, U_status=? WHERE U_id=?";
  
  con.query(sql, [U_name, U_DOB, U_Mo_Num, U_Add, U_Gender, U_Type, U_Email, U_Password, U_DORegistration, U_status, req.params.id], (err, result) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: "✅ User updated successfully" });
  });
});

// Delete user

app.delete("/api/deleteUser/:U_id", (req, res) => {
  const U_id = req.params.U_id;
  const query = "DELETE FROM user_registration WHERE U_id = ?";

  con.query(query, [U_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error" });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    res.status(200).json({ message: "Book deleted successfully", result });
  });
});

// Block and unblock
// Block User API
app.put("/api/blockUser/:U_id", (req, res) => {
  const U_id = req.params.U_id;
  const query = "UPDATE user_registration SET U_status = 'blocked' WHERE U_id = ?";

  con.query(query, [U_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error" });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    res.status(200).json({ message: "User blocked successfully", result });
  });
});

// Unblock User API
app.put("/api/unblockUser/:U_id", (req, res) => {
  const U_id = req.params.U_id;
  const query = "UPDATE user_registration SET U_status = 'active' WHERE U_id = ?";

  con.query(query, [U_id], (err, result) => {
    if (err) {
      console.error("Error executing query: ", err);
      return res.status(500).json({ message: "Server error" });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    res.status(200).json({ message: "User unblocked successfully", result });
  });
});

// Get user Data API
//Userdata
app.get("/api/getUser/:U_id", (req, res) => {
  const U_id = req.params.U_id;
  const query = "SELECT U_name, U_Mo_Num, U_Add, U_Email FROM user_registration WHERE U_id = ?";

  con.query(query, [U_id], (err, result) => {
    if (err) {
      console.error("Error fetching user data", err);
      return res.status(500).json({ message: "Server error" });
    }
    if (result.length === 0) {
      return res.status(404).json({ message: "User not found" });
    }
    res.status(200).json(result[0]);
  });
});

//Updated User Data

app.put("/api/updateUser/:U_id", (req, res) => {
  const U_id = req.params.U_id;
  const { U_name, U_Mo_Num, U_Add } = req.body;
  const query = "UPDATE user_registration SET U_name = ?, U_Mo_Num = ?, U_Add = ? WHERE U_id = ?";

  con.query(query, [U_name, U_Mo_Num, U_Add, U_id], (err, result) => {
    if (err) {
      console.error("Error updating profile", err);
      return res.status(500).json({ message: "Server error" });
    }
    res.status(200).json({ message: "Profile updated successfully" });
  });
});

// app.post('/api/addtosub', (req, res) => {
//   const { user_id, course_id } = req.body;

//   if (!user_id || !course_id) {
//       return res.status(400).json({ error: 'User ID and Course ID are required' });
//   }

//   // Check if the user is already subscribed to this course
//   const checkQuery = "SELECT * FROM tbl_sub WHERE user_id = ? AND course_id = ?";
//   con.query(checkQuery, [user_id, course_id], (err, result) => {
//       if (err) {
//           console.error("Error checking subscription:", err);
//           return res.status(500).json({ error: "Database error" });
//       }
//       if (result.length > 0) {
//           return res.status(400).json({ error: "You are already subscribed to this course" });
//       }

//       // Fetch the course price
//       const priceQuery = "SELECT course_price FROM tbl_course WHERE course_id = ?";
//       con.query(priceQuery, [course_id], (err, result) => {
//           if (err) {
//               console.error("Error fetching course price:", err);
//               return res.status(500).json({ error: "Failed to fetch course price" });
//           }

//           if (result.length === 0) {
//               return res.status(404).json({ error: "Course not found" });
//           }

//           const coursePrice = result[0].course_price;

//           // Insert the subscription
//           const insertQuery = "INSERT INTO tbl_sub (user_id, course_id, course_price, subscribed_at) VALUES (?, ?, ?, NOW())";
//           con.query(insertQuery, [user_id, course_id, coursePrice], (err, result) => {
//               if (err) {
//                   console.error("Error inserting subscription:", err);
//                   return res.status(500).json({ error: "Failed to subscribe to the course" });
//               }
//               res.json({ message: "Course subscribed successfully", subscriptionId: result.insertId });
//           });
//       });
//   });
// });



// exp sub

app.post('/api/addtosub', (req, res) => {
  const { user_id, course_id } = req.body;

  if (!user_id || !course_id) {
    return res.status(400).json({ error: 'User ID and Course ID are required' });
  }

  // Check if user is already subscribed
  const checkQuery = "SELECT * FROM tbl_sub WHERE user_id = ? AND course_id = ?";
  con.query(checkQuery, [user_id, course_id], (err, result) => {
    if (err) return res.status(500).json({ error: "Database error" });
    if (result.length > 0) return res.status(400).json({ error: "Already subscribed" });

    // Fetch course duration
    const courseQuery = "SELECT course_price, course_duration FROM tbl_course WHERE course_id = ?";
    con.query(courseQuery, [course_id], (err, result) => {
      if (err) return res.status(500).json({ error: "Failed to fetch course data" });
      if (result.length === 0) return res.status(404).json({ error: "Course not found" });

      const { course_price, course_duration } = result[0];

      // Calculate expiry date based on months
      let expiryDate = new Date();
      expiryDate.setMonth(expiryDate.getMonth() + parseInt(course_duration));
      expiryDate = new Date(expiryDate); // Ensure proper handling of date updates

      // Convert to DD/MM/YYYY format
      const day = expiryDate.getDate().toString().padStart(2, '0');
      const month = (expiryDate.getMonth() + 1).toString().padStart(2, '0'); // Months are 0-indexed
      const year = expiryDate.getFullYear();
      const formattedExpiryDate = `${day}/${month}/${year}`;

      // Convert to MySQL DATETIME format for database storage
      const mysqlExpiryDate = expiryDate.toISOString().slice(0, 19).replace('T', ' ');

      console.log("Expiry Date (DD/MM/YYYY):", formattedExpiryDate); // Debugging Log

      // Insert Subscription with Expiry Date
      const insertQuery = "INSERT INTO tbl_sub (user_id, course_id, course_price, subscribed_at, expiry_date) VALUES (?, ?, ?, NOW(), ?)";
      con.query(insertQuery, [user_id, course_id, course_price, mysqlExpiryDate], (err, result) => {
        if (err) {
          console.error("Insert Error:", err); // Log error if insertion fails
          return res.status(500).json({ error: "Failed to subscribe to the course" });
        }
        res.json({ 
          message: "Course subscribed successfully", 
          subscriptionId: result.insertId, 
          expiryDate: formattedExpiryDate 
        });
      });
    });
  });
});

// Check Expired Subscriptions

app.post("/api/getsubdata", (req, res) => {
  const { U_id } = req.body;
  const query = `
  SELECT a.sub_id, a.user_id, a.course_id, b.course_name, b.course_price, b.course_image, a.expiry_date 
  FROM tbl_sub AS a 
  INNER JOIN tbl_course AS b ON a.course_id = b.course_id 
  WHERE a.user_id = ? AND a.expiry_date > NOW()`;

  
  con.query(query, [U_id], (err, result) => {
      if (err) return res.status(500).json({ error: "Failed to fetch subscription data" });
      res.status(200).send(result);
  });
});

//  Automatically Remove Expired Subscriptions 
// const schedule = require('node-schedule');

// schedule.scheduleJob('0 0 * * *', () => {  // Runs every midnight
//     const query = "DELETE FROM tbl_sub WHERE expiry_date < NOW()";
//     con.query(query, (err, result) => {
//         if (err) console.error("Error removing expired subscriptions:", err);
//         else console.log("Expired subscriptions removed:", result.affectedRows);
//     });
// });
const schedule = require('node-schedule');

// Schedule a job to run at midnight (00:00) every day
schedule.scheduleJob('0 0 * * *', () => {
    console.log("Running cleanup job to remove expired subscriptions...");

    const deleteQuery = "DELETE FROM tbl_sub WHERE expiry_date < NOW()";
    con.query(deleteQuery, (err, result) => {
        if (err) {
            console.error("Error deleting expired subscriptions:", err);
        } else {
            console.log(`Deleted ${result.affectedRows} expired subscriptions.`);
        }
    });
});



// Forgot password of user

// //email
// app.post("/api/sendmail", (req, res) => {

//   const U_Email = req.body.U_Email;
//   console.log(U_Email);

//   const ins = "select * from user_registration where U_Email=?";
//   con.query(ins, [U_Email], (err, result) => {
//     if (result.length > 0) {
//       var U_Email = result[0].U_Email;
//       var U_Password = result[0].U_Password;

//       const smtpTransport = nodemailer.createTransport({
//         host: "smtp.gmail.com",
//         port: 587,
//         secure: false,
//         auth: {
//           user: "ebookclubproject@gmail.com",
//           pass: "jygbspekwbxisnaz",
//         },
//         tls: {
//           rejectUnauthorized: false
//         }
//       });
//       const message = {
//         from: "ebookclubproject@gmail.com",
//         to:U_Email,

//         subject: "Ebook Club House",
//         text: "Hello, User Your Password is--->>" + U_Password + ".",
//       };

//       smtpTransport.sendMail(message, (error, info) => {
//         if (error) {
//           console.error(error);
//         } else {
//           //console.log("Email sent:", info.response);
//           res.send({ message: "Password Send Successfully" });
//         }
//       });

//     }
//     else {
//       res.send({ message: "Please Enter Valid E-mail" });
//     }

//   });
// });

// Configure Nodemailer



const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: "ebookclubproject@gmail.com", // Replace with your Gmail address
    pass: "jygbspekwbxisnaz",   // Replace with the App Password
  },
});





// Generate and send a verification code
app.post("/api/send-code", (req, res) => {
  const { email } = req.body;
  const verificationCode = Math.floor(100000 + Math.random() * 900000).toString();
 
  con.query("UPDATE user_registration  SET verification_code = ? WHERE U_Email = ?", [verificationCode, email], (err, result) => {
    if (err) return res.status(500).json({ message: "Database error" });

    if (result.affectedRows === 0) return res.status(404).json({ message: "Email not found" });

    const mailOptions = {
      from: "ebookclubproject@gmail.com",
      to: email,
      subject: "Test Email",
      text: `Your OTP for password reset is: ${verificationCode}. It is valid for 10 minutes.`,
    };
    
    transporter.sendMail(mailOptions, (error, info) => {
      if (error) {
        console.error("Error sending email:", error);
        return res.status(500).json({ message: "Email could not be sent", error });
      }
      console.log("Email sent successfully:", info.response);
      res.json({ message: "Verification code sent to email" });
    });
    
  });
});

// Verify the entered code
app.post("/api/verify-code", (req, res) => {
  const { email, verificationCode } = req.body;

  con.query("SELECT * FROM user_registration  WHERE U_Email = ? AND verification_code = ?", [email, verificationCode], (err, results) => {
    if (err) return res.status(500).json({ message: "Database error" });

    if (results.length === 0) return res.status(400).json({ message: "Invalid verification code" });

    res.json({ message: "Verification successful, you can reset your password" });
  });
});

// Reset the password
app.post("/api/resetpassword", (req, res) => {
  const { email, newPassword } = req.body;

  con.query("UPDATE user_registration SET U_Password = ?, verification_code = NULL WHERE U_Email = ?", 
    [newPassword, email], 
    (err, result) => {
      if (err) {
        console.error("Database error:", err);
        return res.status(500).json({ message: "Database error" });
      }
      if (result.affectedRows === 0) {
        console.log("Password update failed for:", email);
        return res.status(404).json({ message: "Error updating password" });
      }
      console.log("Password updated successfully for:", email);
      res.json({ message: "Password reset successfully" });
  });
  
});

// palce order

// Place Order API
app.post("/api/placeorder", (req, res) => {
  console.log("Received Order Data:", req.body);
    const { U_id, billing_details, cart, total, payment_method } = req.body;

    if (!U_id || !cart || cart.length === 0) {
        return res.status(400).json({ success: false, message: "Invalid order details" });
    }

    // Insert Order into the Database
    const orderQuery = `
        INSERT INTO orders (U_id, first_name, last_name, email, phone, address, city, zip, country, total, payment_method, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const orderValues = [
        U_id, billing_details.first_name, billing_details.last_name,
        billing_details.email, billing_details.phone, billing_details.address,
        billing_details.city, billing_details.zip, billing_details.country,
        total, payment_method, "Pending"
    ];

    con.query(orderQuery, orderValues, (orderError, orderResult) => {
        if (orderError) {
          console.error("Error inserting order:", orderError);
            console.error("Error placing order:", orderError);
            return res.status(500).json({ success: false, message: "Internal server error" });
        }

        const order_id = orderResult.insertId; // Get inserted order ID

        // Insert Order Items
        const orderItemsQuery = `
            INSERT INTO order_items (order_id, book_id, book_name, book_price, book_qty)
            VALUES ?
        `;
        const orderItemsValues = cart.map(item => [order_id, item.book_id, item.book_name, item.book_price, item.book_qty]);
        
        con.query(orderItemsQuery, [orderItemsValues], (itemsError) => {
            if (itemsError) {
                console.error("Error inserting order items:", itemsError);
                return res.status(500).json({ success: false, message: "Failed to insert order items" });
            }

            return res.status(200).json({ success: true, order_id });
        });
    });
});

//my orders 
app.post("/api/my-orders/:user_id", (req, res) => {
  const user_id = req.params.user_id;

  console.log("Fetching orders for userId:", user_id);

  const query = `
    SELECT 
      o.order_no,
      o.book_qty,
      b.book_name,
      b.book_image,
      b.author_name
    FROM 
      tbl_order o
    JOIN 
      tbl_book b ON o.book_id = b.book_id
    WHERE 
      o.user_id = ?
  `;

  con.query(query, [user_id], (err, results) => {
    if (err) {
      console.error("Error fetching orders:", err);
      return res.status(500).json({ success: false, error: "Failed to fetch orders" });
    }

    if (results.length === 0) {
      return res.status(404).json({ success: false, message: "No orders found for this user" });
    }

    console.log("Orders fetched successfully:", results);
    res.json({ success: true, orders: results });
  });
});





// Start the server
const PORT = 1337;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});